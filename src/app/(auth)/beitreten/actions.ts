"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { formObject, fromZod, zf, type FormState } from "@/lib/form";
import { checkFormToken } from "@/lib/form-token";
import { rateLimit } from "@/lib/rate-limit";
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
    phone: zf.optText(50),
    birthday: zf.optDate(),
    street: zf.optText(200),
    zip: zf.optText(20),
    city: zf.optText(120),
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
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "local";
  if (!rateLimit(`join:${ip}`, 5, 60 * 60_000)) return { error: "Zu viele Anträge von deiner Verbindung. Bitte versuche es später erneut." };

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
    db.member.findFirst({ where: { clubId: club.id, email: data.email } }),
  ]);
  if (member) return { error: "Mit dieser E-Mail-Adresse bist du bereits Mitglied. Melde dich gern direkt beim Vorstand." };
  if (duplicate) return ok;
  if (pending >= MAX_PENDING_APPLICATIONS) return { error: "Gerade können keine Anträge angenommen werden. Bitte wende dich direkt an den Verein." };

  await db.membershipApplication.create({ data: { ...data, clubId: club.id, feeCategoryId: category?.id ?? null } });
  await logActivity({ clubId: club.id, action: "application_received", detail: `${data.firstName} ${data.lastName}` });

  const brand = mailBrand(club);
  await trySendMail({
    to: data.email,
    subject: `Dein Beitrittsantrag beim ${club.name}`,
    text: `Hallo ${data.firstName},\n\nvielen Dank für deinen Antrag auf Mitgliedschaft beim ${club.name}. Der Vorstand sieht ihn sich an und meldet sich bei dir.\n\nFalls du den Antrag nicht gestellt hast, kannst du diese E-Mail ignorieren. Dann wird er vom Vorstand gelöscht.`,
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
  return ok;
}
