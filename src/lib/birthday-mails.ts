import "server-only";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { BIRTHDAY_SEND_FROM_HOUR, birthdayKeys, isBirthday, viennaHour } from "@/lib/birthday";
import { birthdayGreeting } from "@/lib/birthday-template";
import { mailBrand } from "@/lib/branding";
import { viennaDateString } from "@/lib/format";
import { activeLicense } from "@/lib/license";
import { fillPlaceholders, trySendMail } from "@/lib/mail";

/**
 * Clubs that switched it on greet their members by e-mail on their birthday – those members the board ticked
 * "Geburtstagsmail versenden" for. Subject and text are the club's birthday template. Runs every hour and sends
 * from the morning on (Vienna time); a member is marked with the year, so the greeting goes out once however
 * often this runs. A mail that could not be sent is tried again with the next run of the same day, never on a
 * later day. Members who left, and members who switched the club's e-mails off in their profile, get none.
 */
export async function sendBirthdayMails(now = new Date()) {
  if (viennaHour(now) < BIRTHDAY_SEND_FROM_HOUR) return 0;
  const today = viennaDateString(now);
  const year = Number(today.slice(0, 4));
  // only today's birthdays leave the database: month and day are compared there
  const due = await db.$queryRaw<{ id: string }[]>`
    SELECT m."id" FROM "Member" m JOIN "Club" c ON c."id" = m."clubId"
    WHERE c."birthdayMails" AND 'MITGLIEDER' = ANY (c."modules"::text[])
      AND m."birthdayMail" AND m."birthday" IS NOT NULL AND m."status"::text <> 'AUSGETRETEN'
      AND (m."birthdayMailYear" IS NULL OR m."birthdayMailYear" < ${year})
      AND to_char(m."birthday", 'MM-DD') = ANY (${birthdayKeys(today)})`;
  if (!due.length) return 0;
  const members = await db.member.findMany({
    where: { id: { in: due.map((d) => d.id) } },
    include: { club: true, user: { select: { emailNotifications: true } } },
  });
  const licensed = new Map<string, boolean>();
  const greetings = new Map<string, { subject: string; body: string }>();
  const sentBy = new Map<string, number>();
  for (const member of members) {
    const { club } = member;
    if (!member.birthdayMail || !member.birthday || !isBirthday(member.birthday, today) || member.user?.emailNotifications === false) continue;
    if (!licensed.has(club.id)) licensed.set(club.id, !!(await activeLicense(club.id)));
    if (!licensed.get(club.id)) continue;
    // claim first, so two instances (or two runs) never greet twice
    const { count } = await db.member.updateMany({
      where: { id: member.id, OR: [{ birthdayMailYear: null }, { birthdayMailYear: { lt: year } }] },
      data: { birthdayMailYear: year },
    });
    if (!count) continue;
    if (!greetings.has(club.id)) greetings.set(club.id, await birthdayGreeting(club.id));
    const greeting = greetings.get(club.id)!;
    const values = { vorname: member.firstName, nachname: member.lastName, verein: club.name };
    const ok = await trySendMail({
      to: member.email,
      subject: fillPlaceholders(greeting.subject, values),
      text: fillPlaceholders(greeting.body, values),
      replyTo: club.email ?? undefined,
      brand: mailBrand(club),
    });
    if (ok) sentBy.set(club.id, (sentBy.get(club.id) ?? 0) + 1);
    // not sent: free the mark, the next run of today tries again
    else await db.member.updateMany({ where: { id: member.id, birthdayMailYear: year }, data: { birthdayMailYear: member.birthdayMailYear } });
  }
  let sent = 0;
  for (const [clubId, count] of sentBy) {
    sent += count;
    await logActivity({ clubId, action: "birthday_mails_sent", detail: count === 1 ? "1 Mitglied" : `${count} Mitglieder` });
  }
  return sent;
}
