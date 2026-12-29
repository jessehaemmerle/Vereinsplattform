import "server-only";
import { db } from "@/lib/db";
import { BIRTHDAY_TEMPLATE_NAME, DEFAULT_BIRTHDAY_SUBJECT, DEFAULT_BIRTHDAY_TEXT } from "@/lib/birthday";

/**
 * The club's birthday greeting is a template like any other under "Nachrichten", with one difference: it has a
 * job (the daily birthday mails), so there is exactly one per club and it cannot be deleted or renamed. It is
 * created with the standard greeting the first time the club opens its messages.
 */
export async function ensureBirthdayTemplate(clubId: string) {
  return db.emailTemplate.upsert({
    where: { clubId_purpose: { clubId, purpose: "BIRTHDAY" } },
    update: {},
    create: { clubId, purpose: "BIRTHDAY", name: BIRTHDAY_TEMPLATE_NAME, subject: DEFAULT_BIRTHDAY_SUBJECT, body: DEFAULT_BIRTHDAY_TEXT },
  });
}

/** Subject and text of the club's greeting; the standard one if the club never opened its templates. */
export async function birthdayGreeting(clubId: string) {
  const template = await db.emailTemplate.findUnique({ where: { clubId_purpose: { clubId, purpose: "BIRTHDAY" } }, select: { subject: true, body: true } });
  return template ?? { subject: DEFAULT_BIRTHDAY_SUBJECT, body: DEFAULT_BIRTHDAY_TEXT };
}
