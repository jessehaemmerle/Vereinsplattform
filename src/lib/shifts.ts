import "server-only";
import { db } from "@/lib/db";

/** Signs a member up for a shift if a place is free. Returns an error text or null. */
export async function signUp(shiftId: string, memberId: string) {
  const shift = await db.shift.findUnique({ where: { id: shiftId }, include: { _count: { select: { signups: true } } } });
  if (!shift) return "Dienst nicht gefunden.";
  if (shift._count.signups >= shift.slots) return "Dieser Dienst ist schon voll besetzt.";
  const created = await db.shiftSignup.upsert({ where: { shiftId_memberId: { shiftId, memberId } }, create: { shiftId, memberId }, update: {} });
  // two people taking the last place at the same moment: the later one steps back
  const taken = await db.shiftSignup.findMany({ where: { shiftId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  if (taken.findIndex((s) => s.id === created.id) >= shift.slots) {
    await db.shiftSignup.delete({ where: { id: created.id } });
    return "Dieser Dienst ist gerade voll geworden.";
  }
  return null;
}

const HOUR = 3_600_000;
/** Candidates for a reminder start within this window; reminderDue decides on the moment. */
export const REMINDER_WINDOW_MS = 31 * HOUR;

const viennaParts = (d: Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Vienna",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { day: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
};

/**
 * When the day-before reminder goes out: from 17:00 (Vienna) on the day before the shift, or as soon as
 * fewer than 14 hours remain – but not between midnight and 7:00 unless the shift is about to start.
 */
export function reminderDue(startsAt: Date, now: Date) {
  const remaining = startsAt.getTime() - now.getTime();
  if (remaining <= 0 || remaining > REMINDER_WINDOW_MS) return false;
  const here = viennaParts(now);
  if (here.hour < 7 && remaining > 3 * HOUR) return false;
  if (remaining <= 14 * HOUR) return true;
  const dayBefore = viennaParts(new Date(startsAt.getTime() - 24 * HOUR)).day;
  return here.day === dayBefore && here.hour >= 17;
}

export function shiftTime(shift: { startsAt: Date; endsAt: Date | null }) {
  const date = new Intl.DateTimeFormat("de-AT", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "Europe/Vienna" }).format(shift.startsAt);
  const time = new Intl.DateTimeFormat("de-AT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" });
  return `${date}, ${time.format(shift.startsAt)}${shift.endsAt ? `–${time.format(shift.endsAt)}` : ""} Uhr`;
}

/**
 * Day-before reminders: every shift starting within the reminder window gets one e-mail (and push) to each helper.
 * The shift is claimed first, so two runs never send twice.
 */
export async function sendShiftReminders(now = new Date()) {
  const { trySendMail } = await import("@/lib/mail");
  const { mailBrand } = await import("@/lib/branding");
  const { clubUrl } = await import("@/lib/hosts");
  const { pushToMembers, safePush } = await import("@/lib/push");
  const shifts = await db.shift.findMany({
    where: { reminderSentAt: null, startsAt: { gt: now, lt: new Date(now.getTime() + REMINDER_WINDOW_MS) }, club: { features: { has: "DIENSTPLAENE" } } },
    include: { club: true, event: true, signups: { include: { member: { include: { user: { select: { emailNotifications: true } } } } } } },
  });
  let mails = 0;
  for (const shift of shifts) {
    if (!reminderDue(shift.startsAt, now)) continue;
    const { count } = await db.shift.updateMany({ where: { id: shift.id, reminderSentAt: null }, data: { reminderSentAt: now } });
    if (!count || !shift.signups.length) continue;
    const when = shiftTime(shift);
    const brand = mailBrand(shift.club);
    for (const { member } of shift.signups) {
      if (member.status === "AUSGETRETEN" || member.user?.emailNotifications === false) continue;
      const sent = await trySendMail({
        to: member.email,
        subject: `Erinnerung: ${shift.title} bei ${shift.event.title}`,
        text: `Hallo ${member.firstName},\n\ndanke, dass du mithilfst! Zur Erinnerung:\n\n${shift.title} bei ${shift.event.title}\n${when}${shift.event.location ? `\n${shift.event.location}` : ""}${shift.notes ? `\n${shift.notes}` : ""}\n\nFalls du doch nicht kannst, trag dich bitte im Mitgliederbereich aus, damit jemand anderer einspringen kann:\n${clubUrl(shift.club.slug, "/mein-bereich")}`,
        replyTo: shift.club.email,
        brand,
      });
      if (sent) mails++;
    }
    await safePush(() =>
      pushToMembers(
        shift.signups.map((s) => s.memberId),
        { title: `Morgen: ${shift.title}`, body: `${shift.event.title}, ${when}`, url: "/mein-bereich", tag: `shift-${shift.id}` },
      ),
    );
  }
  return mails;
}
