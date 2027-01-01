import "server-only";
import { db } from "@/lib/db";
import { mailBrand } from "@/lib/branding";
import { failureReport, type DeliveryFailure } from "@/lib/delivery-events";
import { formatDate } from "@/lib/format";
import { clubUrl } from "@/lib/hosts";
import { trySendMail } from "@/lib/mail";
import { settleMailing } from "@/lib/mailing";
import { MAILING_KIND_LABELS } from "@/lib/mailing-text";

/**
 * Mails that did not arrive, and telling the sender about them.
 *
 * The mail provider reports a mail that came back some time after it took it (webhook). The line of the mailing
 * turns from "sent" to "failed" with the reason. A job then gathers what failed per mailing – reported by the
 * provider or refused right at sending – and mails one summary to whoever sent it, instead of one mail per address.
 */

/** Reports for one mailing trickle in over minutes: wait until none came for this long, then send one summary. */
const QUIET_MS = 10 * 60_000;
/** The summary itself could not be sent for this long: stop trying (the delivery log still shows everything). */
const GIVE_UP_MS = 24 * 3_600_000;

/** Notes a reported failure at its line. Returns what happened, for the log. */
export async function recordDeliveryFailure(failure: DeliveryFailure): Promise<"recorded" | "known" | "unknown"> {
  let delivery = await db.emailDelivery.findFirst({ where: { providerId: failure.messageId }, select: { id: true, logId: true, bouncedAt: true } });
  // the report was faster than the note of the provider's id: the metadata sent along names line and attempt
  if (!delivery && failure.deliveryId && failure.attempt) {
    delivery = await db.emailDelivery.findFirst({
      where: { id: failure.deliveryId, attempts: failure.attempt, providerId: null, status: "SENDING" },
      select: { id: true, logId: true, bouncedAt: true },
    });
  }
  // not a mail of a mailing (password link, reminder …), or a line deleted with its member
  if (!delivery) return "unknown";
  if (delivery.bouncedAt) return "known";
  const { count } = await db.emailDelivery.updateMany({
    where: { id: delivery.id, bouncedAt: null, status: { in: ["SENT", "SENDING"] } },
    data: { status: "FAILED", error: failure.reason.slice(0, 300), bouncedAt: new Date(), providerId: failure.messageId, failureReportedAt: null },
  });
  if (!count) return "known";
  await settleMailing(delivery.logId);
  return "recorded";
}

/** One summary per mailing with failures nobody was told about yet. Returns how many summaries went out. */
export async function sendFailureReports(now = new Date()) {
  const open = await db.emailDelivery.groupBy({
    by: ["logId"],
    where: { status: "FAILED", failureReportedAt: null },
    _max: { updatedAt: true },
  });
  let sent = 0;
  for (const group of open) {
    const latest = group._max.updatedAt;
    if (!latest || now.getTime() - latest.getTime() < QUIET_MS) continue;
    const log = await db.emailLog.findUnique({ where: { id: group.logId }, include: { club: true, sender: { select: { name: true, email: true } } } });
    // still going out (or being sent again): the summary follows when it is through
    if (!log || !log.finishedAt) continue;
    const lines = await db.emailDelivery.findMany({
      where: { logId: log.id, status: "FAILED", failureReportedAt: null },
      orderBy: { name: "asc" },
      select: { id: true, name: true, email: true, error: true },
    });
    if (!lines.length) continue;
    const markReported = () => db.emailDelivery.updateMany({ where: { id: { in: lines.map((l) => l.id) } }, data: { failureReportedAt: now } });

    // whoever sent it; if that login is gone, the club's admins
    const recipients = log.sender
      ? [log.sender]
      : await db.user.findMany({ where: { clubId: log.clubId, role: "ADMIN", passwordHash: { not: null } }, select: { name: true, email: true } });
    if (!recipients.length) {
      await markReported();
      continue;
    }
    const followUp = (await db.emailDelivery.count({ where: { logId: log.id, failureReportedAt: { not: null } } })) > 0;
    let delivered = false;
    for (const recipient of recipients) {
      const mail = failureReport({
        greeting: recipient.name.split(" ")[0] || recipient.name,
        kind: MAILING_KIND_LABELS[log.kind],
        subject: log.subject,
        sentOn: formatDate(log.sentAt),
        total: log.total,
        lines: lines.map((l) => ({ name: l.name, email: l.email, reason: l.error ?? "Die E-Mail konnte nicht gesendet werden." })),
        followUp,
        url: clubUrl(log.club.slug, `/nachrichten/versand/${log.id}`),
      });
      if (await trySendMail({ to: recipient.email, ...mail, brand: mailBrand(log.club) })) delivered = true;
    }
    if (delivered) sent++;
    else console.error(`[mail] Zustellbericht zu Versand ${log.id} konnte nicht gesendet werden`);
    // not sent: tried again with the next run, until it is pointless
    if (delivered || now.getTime() - latest.getTime() > GIVE_UP_MS) await markReported();
  }
  return sent;
}
