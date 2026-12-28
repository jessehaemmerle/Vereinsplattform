"use server";

import { after } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { formObject, fromZod, zf, type FormState } from "@/lib/form";
import { checkFormToken } from "@/lib/form-token";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/client-ip";
import { getTenant } from "@/lib/tenant";
import { hasFeature } from "@/lib/features";
import { bicField, ibanField } from "@/lib/sepa";
import { trySendMail } from "@/lib/mail";
import { mailBrand } from "@/lib/branding";
import { clubUrl } from "@/lib/hosts";
import { logActivity } from "@/lib/activity";

/** Stops a flood of applications from filling the database; real clubs never get near this. */
const MAX_PENDING_APPLICATIONS = 200;

const schema = z
  .object({
    firstName: zf.text("Vorname", 80),
    lastName: zf.text("Nachname", 80),
    email: zf.email(),
    // the board needs to reach a new member and send post: phone and address are part of every application
    phone: zf.text("Telefon", 50),
    birthday: zf.optDate(),
    street: zf.text("Straße und Hausnummer", 200),
    zip: zf.text("PLZ", 20),
    city: zf.text("Ort", 120),
    feeCategoryId: zf.optText(40),
    message: zf.optText(3000),
    sepaIban: ibanField(),
    sepaBic: bicField(),
    sepaHolder: zf.optText(70),
    sepaConsent: zf.checkbox(),
    consent: z.literal("on", { error: "Bitte stimme der Verarbeitung deiner Angaben zu" }),
  })
  .refine((d) => !d.sepaIban || d.sepaConsent, { message: "Bitte erteile das Mandat oder lass die IBAN leer", path: ["sepaConsent"] })
  .refine((d) => !d.birthday || (d.birthday < new Date() && d.birthday.getUTCFullYear() > 1900), {
    message: "Bitte prüfe das Geburtsdatum",
    path: ["birthday"],
  });

export async function submitApplication(_: FormState, formData: FormData): Promise<FormState> {
  const ok = { ok: "Danke! Dein Antrag ist beim Verein angekommen. Du bekommst gleich eine Bestätigung per E-Mail und hörst bald vom Vorstand." };
  const tenant = await getTenant();
  const club = tenant.kind === "club" ? tenant.club : null;
  if (!club || !hasFeature(club, "BEITRITT")) return { error: "Dieser Verein nimmt keine Online-Anträge an." };
  // bots fill hidden fields and submit instantly; answer like a success so they learn nothing
  if (String(formData.get("website") ?? "") !== "" || !checkFormToken(String(formData.get("t") ?? ""))) return ok;
  if (!rateLimit(`join:${await clientIp()}`, 5, 60 * 60_000)) return { error: "Zu viele Anträge von deiner Verbindung. Bitte versuche es später erneut." };

  const parsed = schema.safeParse({ sepaConsent: "false", ...formObject(formData) });
  if (!parsed.success) return fromZod(parsed.error);
  const { consent: _c, sepaConsent: _s, feeCategoryId, ...data } = parsed.data;
  void _c;
  void _s;
  if (!club.creditorId || !club.iban) Object.assign(data, { sepaIban: null, sepaBic: null, sepaHolder: null });
  const category = feeCategoryId ? await db.feeCategory.findFirst({ where: { id: feeCategoryId, clubId: club.id } }) : null;

  const [pending, duplicate, member] = await Promise.all([
    db.membershipApplication.count({ where: { clubId: club.id } }),
    db.membershipApplication.findFirst({ where: { clubId: club.id, email: data.email } }),
    // someone who left may apply again like anybody else
    db.member.findFirst({ where: { clubId: club.id, email: data.email, status: { not: "AUSGETRETEN" } } }),
  ]);
  const brand = mailBrand(club);
  // The name goes into a mail to an address nobody has confirmed yet: letters only, so it cannot carry a link.
  const greeting = data.firstName
    .replace(/[^\p{L}\p{M}' -]/gu, "")
    .trim()
    .slice(0, 40);
  const hello = greeting ? `Hallo ${greeting},` : "Hallo,";
  if (member) {
    // Same answer as for a new applicant: the form must not reveal who is a member. The person learns it by mail.
    after(() =>
      trySendMail({
        to: data.email,
        subject: `Dein Beitrittsantrag beim ${club.name}`,
        text: `${hello}\n\nfür diese E-Mail-Adresse wurde ein Antrag auf Mitgliedschaft beim ${club.name} gestellt. Du bist dort aber bereits als Mitglied eingetragen, deshalb haben wir keinen neuen Antrag angelegt.\n\nFalls du das nicht warst, kannst du diese E-Mail ignorieren.`,
        replyTo: club.email,
        brand,
      }),
    );
    return ok;
  }
  if (duplicate) return ok;
  if (pending >= MAX_PENDING_APPLICATIONS) return { error: "Gerade können keine Anträge angenommen werden. Bitte wende dich direkt an den Verein." };

  await db.membershipApplication.create({ data: { ...data, clubId: club.id, feeCategoryId: category?.id ?? null } });
  await logActivity({ clubId: club.id, action: "application_received", detail: `${data.firstName} ${data.lastName}` });

  after(async () => {
    await trySendMail({
      to: data.email,
      subject: `Dein Beitrittsantrag beim ${club.name}`,
      text: `${hello}\n\nvielen Dank für deinen Antrag auf Mitgliedschaft beim ${club.name}. Der Vorstand sieht ihn sich an und meldet sich bei dir.\n\nFalls du den Antrag nicht gestellt hast, kannst du diese E-Mail ignorieren. Dann wird er vom Vorstand gelöscht.`,
      replyTo: club.email,
      brand,
    });
    const board = await db.user.findMany({
      where: { clubId: club.id, role: { in: ["ADMIN", "SCHRIFTFUEHRER"] }, emailNotifications: true, passwordHash: { not: null } },
      select: { email: true },
    });
    for (const u of board) {
      await trySendMail({
        to: u.email,
        subject: `Neuer Beitrittsantrag: ${data.firstName} ${data.lastName}`,
        text: `${data.firstName} ${data.lastName} möchte Mitglied werden.\n\nAntrag ansehen und annehmen:\n${clubUrl(club.slug, "/mitglieder/antraege")}`,
        brand,
      });
    }
  });
  return ok;
}
