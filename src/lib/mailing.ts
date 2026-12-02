import "server-only";
import { after } from "next/server";
import type { Club, MailingKind } from "@prisma/client";
import { db } from "@/lib/db";
import { mailBrand } from "@/lib/branding";
import { fillPlaceholders, sendMail } from "@/lib/mail";

/**
 * A mailing to many members: every recipient is a line of its own, so the board sees who got the mail and who
 * did not, and can send again to exactly those. The sending goes on after the answer to the browser.
 */
export type MailingRecipient = { memberId: string; email: string; name: string; values: Record<string, string> };
export type MailingOutcome = { id: string; total: number; sent: number; failed: number; done: boolean };

/** How long the browser waits for the result before it is told "still going out". */
const WAIT_MS = 8_000;
const PARALLEL = 3;
/** A line "being sent" for this long was cut off (restart): nobody is working on it any more. */
const STALE_MS = 10 * 60_000;

export const INTERRUPTED = "Der Versand wurde unterbrochen (Neustart). Ob diese E-Mail ankam, ist nicht sicher.";

export async function startMailing(
  club: Pick<Club, "id">,
  input: { kind: MailingKind; subject: string; body: string; replyTo?: string | null; recipients: MailingRecipient[]; meetingId?: string },
): Promise<MailingOutcome> {
  // one line per member, even if a list names someone twice
  const recipients = [...new Map(input.recipients.map((r) => [r.memberId, r])).values()];
  const log = await db.emailLog.create({
    data: {
      clubId: club.id,
      kind: input.kind,
      subject: input.subject,
      body: input.body,
      replyTo: input.replyTo ?? null,
      meetingId: input.meetingId ?? null,
      total: recipients.length,
      recipients: 0,
      deliveries: { createMany: { data: recipients.map((r) => ({ memberId: r.memberId, email: r.email, name: r.name, values: r.values })) } },
    },
  });
  return runAndWait(log.id);
}

/** Sends again to everyone of this mailing who did not get it. Returns null if there is nobody. */
export async function retryMailing(clubId: string, logId: string): Promise<MailingOutcome | null> {
  const log = await db.emailLog.findFirst({ where: { id: logId, clubId, body: { not: null } }, select: { id: true } });
  if (!log) return null;
  const { count } = await db.emailDelivery.updateMany({ where: { logId, status: "FAILED" }, data: { status: "PENDING", error: null } });
  if (!count) return null;
  await db.emailLog.update({ where: { id: logId }, data: { finishedAt: null } });
  return runAndWait(logId);
}

async function runAndWait(logId: string): Promise<MailingOutcome> {
  const run = deliverMailing(logId).catch((error) => console.error(`[mail] Versand ${logId} abgebrochen`, error));
  // keeps the request alive until everything is out, however long the browser waits
  after(() => run);
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([run, new Promise((resolve) => (timer = setTimeout(resolve, WAIT_MS)))]);
  clearTimeout(timer);
  const log = await db.emailLog.findUniqueOrThrow({ where: { id: logId } });
  const counts = await countByStatus(logId);
  return { id: logId, total: log.total, sent: counts.SENT, failed: counts.FAILED, done: counts.PENDING + counts.SENDING === 0 };
}

async function countByStatus(logId: string) {
  const groups = await db.emailDelivery.groupBy({ by: ["status"], where: { logId }, _count: true });
  const counts = { PENDING: 0, SENDING: 0, SENT: 0, FAILED: 0 };
  for (const g of groups) counts[g.status] = g._count;
  return counts;
}

/** Works through the waiting lines of a mailing. Safe to run twice at once: every line is claimed before it is sent. */
export async function deliverMailing(logId: string) {
  const log = await db.emailLog.findUnique({ where: { id: logId }, include: { club: true } });
  if (!log || log.body == null) return;
  const body = log.body;
  const brand = mailBrand(log.club);
  const worker = async () => {
    for (;;) {
      const next = await db.emailDelivery.findFirst({
        where: { logId, status: "PENDING" },
        orderBy: { id: "asc" },
        include: { member: { select: { email: true } } },
      });
      if (!next) return;
      // the address of this moment: after a typo was corrected, a retry reaches the right one
      const email = next.member.email;
      const { count } = await db.emailDelivery.updateMany({
        where: { id: next.id, status: "PENDING" },
        data: { status: "SENDING", attempts: { increment: 1 }, email },
      });
      if (!count) continue;
      const values = next.values as Record<string, string>;
      try {
        await sendMail({
          to: email,
          subject: fillPlaceholders(log.subject, values),
          text: fillPlaceholders(body, values),
          replyTo: log.replyTo ?? undefined,
          brand,
        });
        await db.emailDelivery.update({ where: { id: next.id }, data: { status: "SENT", sentAt: new Date(), error: null } });
      } catch (error) {
        console.error(`[mail] Versand an ${email} fehlgeschlagen`, error);
        const reason = error instanceof Error ? error.message : String(error);
        await db.emailDelivery.update({ where: { id: next.id }, data: { status: "FAILED", error: reason.slice(0, 300) } });
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  await settleMailing(logId);
}

/** Writes the numbers of a mailing from its lines, and closes it once nothing is waiting any more. */
async function settleMailing(logId: string) {
  const counts = await countByStatus(logId);
  const open = counts.PENDING + counts.SENDING;
  const log = await db.emailLog.update({
    where: { id: logId },
    data: { recipients: counts.SENT, failed: counts.FAILED, finishedAt: open ? null : new Date() },
  });
  if (log.meetingId) await db.meeting.updateMany({ where: { id: log.meetingId, clubId: log.clubId }, data: { invitationCount: counts.SENT } });
}

/**
 * After a restart: lines cut off in the middle are marked as failed (the mail may or may not have gone out, so
 * they are not sent again without someone deciding it), waiting lines go out.
 */
export async function resumeMailings() {
  const cutOff = await db.emailDelivery.updateMany({
    where: { status: "SENDING", updatedAt: { lt: new Date(Date.now() - STALE_MS) } },
    data: { status: "FAILED", error: INTERRUPTED },
  });
  const open = await db.emailLog.findMany({ where: { finishedAt: null, body: { not: null } }, select: { id: true } });
  let resumed = 0;
  for (const { id } of open) {
    // somebody is at work on it right now
    if (await db.emailDelivery.count({ where: { logId: id, status: "SENDING" } })) continue;
    const waiting = await db.emailDelivery.count({ where: { logId: id, status: "PENDING" } });
    await deliverMailing(id);
    resumed += waiting;
  }
  return resumed + cutOff.count;
}
