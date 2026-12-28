"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma, type Role } from "@prisma/client";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { getActiveSession, hashPassword, requireUser, verifyPassword } from "@/lib/auth";
import { formObject, fromZod, handleError, zf, type FormState, parseAmount } from "@/lib/form";
import { assertUserCapacity } from "@/lib/license";
import { deleteStoredFile, storeImage } from "@/lib/storage";
import { buildTheme, HEX_PATTERN } from "@/lib/color";
import { FONT_OPTIONS, type FontKey } from "@/lib/font-options";
import { issueToken } from "@/lib/tokens";
import { clubUrl } from "@/lib/hosts";
import { mailBrand } from "@/lib/branding";
import { trySendMail } from "@/lib/mail";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { ROLE_LABELS, STAFF_ROLES } from "@/lib/permissions";
import { FEATURE_LABELS } from "@/lib/features";
import { resetMfa } from "@/lib/mfa-reset";

const clubSchema = z.object({
  name: zf.text("Vereinsname", 100),
  email: z.preprocess((v) => (v === "" ? null : v), zf.email().nullable()),
  address: zf.optText(300),
  iban: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\s/g, "").toUpperCase() || null : v),
    z
      .string()
      .regex(/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/, "IBAN ungültig")
      .nullable(),
  ),
  bankName: zf.optText(100),
  openingBalance: z.preprocess((v) => (typeof v === "string" ? parseAmount(v) : v), z.number({ error: "Kein gültiger Betrag" })),
  birthdayMails: zf.checkbox(),
  birthdayText: zf.optText(2000),
});

export async function updateClub(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("club:manage");
    const parsed = clubSchema.safeParse({ birthdayMails: "false", ...formObject(formData) });
    if (!parsed.success) return fromZod(parsed.error);
    // the opening balance is part of every year's figures: once a year is audited it stays as it is
    if (
      parsed.data.openingBalance !== Number(user.club.openingBalance) &&
      (await db.audit.findFirst({ where: { clubId: user.clubId, completedAt: { not: null } } }))
    )
      return {
        error: "Der Anfangsbestand lässt sich nicht mehr ändern, weil ein Jahr von den Rechnungsprüfern abgeschlossen ist.",
        fieldErrors: { openingBalance: "Gesperrt" },
      };
    await db.club.update({ where: { id: user.clubId }, data: parsed.data });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "settings_updated" });
    revalidatePath("/", "layout");
    return { ok: "Vereinsdaten gespeichert." };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { error: "Ein Verein mit diesem Namen existiert bereits." };
    return handleError(e);
  }
}

const IMAGE_RULES = {
  logo: { field: "logoPath", types: ["png", "jpg"], max: 2 },
  logoDark: { field: "logoDarkPath", types: ["png", "jpg"], max: 2 },
  favicon: { field: "faviconPath", types: ["png", "ico"], max: 0.5 },
  loginImage: { field: "loginImagePath", types: ["jpg", "png", "webp"], max: 5 },
} as const;

const brandingSchema = z.object({
  primaryColor: z
    .string()
    .regex(HEX_PATTERN, "Farbe als #rrggbb angeben")
    .transform((v) => v.toLowerCase()),
  accentColor: z
    .string()
    .regex(HEX_PATTERN, "Farbe als #rrggbb angeben")
    .transform((v) => v.toLowerCase()),
  fontKey: z.enum(Object.keys(FONT_OPTIONS) as [FontKey, ...FontKey[]]),
  loginTitle: zf.optText(120),
  loginText: zf.optText(600),
  emailSenderName: zf.optText(80),
  emailFooter: zf.optText(600),
});

/** White label: colours, font, images, login page and e-mail look of the club. */
export async function updateBranding(_: FormState, formData: FormData): Promise<FormState> {
  const stored: string[] = [];
  try {
    const user = await writer("club:manage");
    const parsed = brandingSchema.safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);

    const files: Partial<Record<(typeof IMAGE_RULES)[keyof typeof IMAGE_RULES]["field"], string | null>> = {};
    const obsolete: string[] = [];
    for (const [input, rule] of Object.entries(IMAGE_RULES)) {
      const current = user.club[rule.field];
      const file = formData.get(input);
      if (file instanceof File && file.size > 0) {
        const name = await storeImage(file, [...rule.types], rule.max * 1024 * 1024);
        stored.push(name);
        files[rule.field] = name;
        if (current) obsolete.push(current);
      } else if (formData.get(`${input}Remove`) === "on" && current) {
        files[rule.field] = null;
        obsolete.push(current);
      }
    }
    await db.club.update({ where: { id: user.clubId }, data: { ...parsed.data, ...files } });
    await Promise.all(obsolete.map(deleteStoredFile));
    await logActivity({ clubId: user.clubId, userId: user.id, action: "branding_updated" });
    revalidatePath("/", "layout");
    const { warnings } = buildTheme(parsed.data.primaryColor, parsed.data.accentColor);
    return { ok: ["Erscheinungsbild gespeichert.", ...warnings].join(" ") };
  } catch (e) {
    await Promise.all(stored.map(deleteStoredFile));
    return handleError(e);
  }
}

export async function inviteUser(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("club:manage");
    const parsed = z.object({ name: zf.text("Name", 100), email: zf.email(), role: z.enum(STAFF_ROLES) }).safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    const { name, email, role } = parsed.data;
    // within this club only: the same address may well have a login in another club
    const existing = await db.user.findUnique({ where: { clubId_email: { clubId: user.clubId, email } } });
    if (existing && existing.role !== "MITGLIED")
      return { error: "Diese Person hat bereits einen Vorstandszugang.", fieldErrors: { email: "Bereits vorhanden" } };
    await assertUserCapacity(user.clubId);
    const target = existing
      ? await db.user.update({ where: { id: existing.id }, data: { role } }) // promote a member login
      : await db.user.create({ data: { name, email, role, clubId: user.clubId } });
    const member = await db.member.findFirst({ where: { clubId: user.clubId, email, userId: null } });
    if (member) await db.member.update({ where: { id: member.id }, data: { userId: target.id } });
    let sent = true;
    if (!target.passwordHash) {
      const token = await issueToken(target.id, "PASSWORD_SETUP");
      sent = await trySendMail({
        to: email,
        subject: `Dein Zugang für ${user.club.name}`,
        text: `Hallo ${name},\n\n${user.name} hat dir einen Zugang als ${ROLE_LABELS[role]} für ${user.club.name} eingerichtet. Lege über diesen Link dein Passwort fest:\n${clubUrl(user.club.slug, `/passwort/${token}`)}\n\nDer Link ist sieben Tage gültig.`,
        brand: mailBrand(user.club),
      });
    }
    await logActivity({ clubId: user.clubId, userId: user.id, action: "user_invited", detail: `${name} (${ROLE_LABELS[role]})` });
    revalidatePath("/einstellungen");
    if (!sent)
      return {
        ok: `Zugang für ${name} angelegt.`,
        error: "Die Einladungs-E-Mail konnte nicht gesendet werden. Bitte den Vereins-Admin der Plattform bitten, den Mailversand zu prüfen.",
      };
    return { ok: target.passwordHash ? `${name} ist jetzt ${ROLE_LABELS[role]}.` : `Einladung an ${email} gesendet.` };
  } catch (e) {
    return handleError(e);
  }
}

export async function changeRole(formData: FormData) {
  await guarded(async () => {
    const user = await writer("club:manage");
    const id = String(formData.get("id"));
    const role = String(formData.get("role")) as Role;
    if (!(STAFF_ROLES as readonly string[]).includes(role) && role !== "MITGLIED") return;
    if (id === user.id) {
      await flash("Deine eigene Rolle kannst du hier nicht ändern. Die Admin-Rolle gibst du mit „Admin-Rolle abgeben“ ab.", "error");
      return;
    }
    const target = await db.user.findFirst({ where: { id, clubId: user.clubId, isPlatformAdmin: false }, include: { member: true } });
    if (!target) return;
    // Admins are equals: one must not be able to demote or remove another (and so take the club over).
    // An admin gives the role up themself; if that is not possible any more, the platform operator steps in.
    // An invitation nobody has accepted yet (no password) is not an admin so far and can be taken back.
    const protectedAdmin = `${target.name} ist Vereins-Admin. Diese Rolle kann nur die Person selbst abgeben oder der Plattform-Betreiber ändern.`;
    if (target.role === "ADMIN" && target.passwordHash && !user.impersonating) {
      await flash(protectedAdmin, "error");
      return;
    }
    // the same test again at the moment of writing: the person may have become an admin in between
    const stillAllowed = {
      id,
      clubId: user.clubId,
      isPlatformAdmin: false,
      ...(user.impersonating ? {} : { NOT: { role: "ADMIN" as const, passwordHash: { not: null } } }),
    };
    if (role === "MITGLIED" && !target.member) {
      // a board login without member record cannot become a plain member – remove access instead (its open links go with it)
      const { count } = await db.user.deleteMany({ where: stillAllowed });
      if (count) await logActivity({ clubId: user.clubId, userId: user.id, action: "role_changed", detail: `${target.name}: Zugang entfernt` });
      await flash(count ? `Zugang von ${target.name} entfernt.` : protectedAdmin, count ? "success" : "error");
      return;
    }
    // a member login that becomes a board login counts against the license like an invited one
    if (target.role === "MITGLIED" && role !== "MITGLIED") await assertUserCapacity(user.clubId);
    const changed = await db.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({ where: stillAllowed, data: { role } });
      if (count) await tx.session.deleteMany({ where: { userId: id } });
      return count > 0;
    });
    if (!changed) {
      await flash(protectedAdmin, "error");
      return;
    }
    await logActivity({ clubId: user.clubId, userId: user.id, action: "role_changed", detail: `${target.name}: ${ROLE_LABELS[role]}` });
    await flash(role === "MITGLIED" ? `${target.name} hat nur noch Zugang zum Mitgliederbereich.` : `${target.name} ist jetzt ${ROLE_LABELS[role]}.`);
  });
  revalidatePath("/einstellungen");
}

/** An admin steps down to a plain board login – only while another admin with a working login remains. */
export async function resignAdmin() {
  let done = false;
  await guarded(async () => {
    const user = await writer("club:manage");
    if (user.impersonating || user.role !== "ADMIN") return;
    done = await db.$transaction(async (tx) => {
      // two admins stepping down at the same moment must not leave the club without one
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`admins:${user.clubId}`}))`;
      const others = await tx.user.count({ where: { clubId: user.clubId, role: "ADMIN", id: { not: user.id }, passwordHash: { not: null } } });
      if (!others) return false;
      await tx.user.update({ where: { id: user.id }, data: { role: "VORSTAND" } });
      await tx.session.deleteMany({ where: { userId: user.id } });
      return true;
    });
    if (!done) {
      await flash("Du bist der einzige Vereins-Admin mit Zugang. Mach zuerst jemand anderen zum Vereins-Admin.", "error");
      return;
    }
    await logActivity({ clubId: user.clubId, userId: user.id, action: "admin_resigned", detail: user.name });
  });
  if (done) redirect("/login");
  revalidatePath("/einstellungen");
}

export async function updateProfile(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.impersonating) return { error: "Im Vereins-Modus kann das eigene Konto nicht geändert werden." };
  const parsed = z
    .object({ name: zf.text("Name", 100), emailNotifications: zf.checkbox() })
    .safeParse({ emailNotifications: "false", ...formObject(formData) });
  if (!parsed.success) return fromZod(parsed.error);
  await db.user.update({ where: { id: user.id }, data: parsed.data });
  revalidatePath("/", "layout");
  return { ok: "Profil gespeichert." };
}

export async function changePassword(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  if (user.impersonating) return { error: "Im Vereins-Modus kann das eigene Konto nicht geändert werden." };
  const parsed = z
    .object({ current: z.string().min(1, "Aktuelles Passwort fehlt"), password: zf.password(), confirm: z.string() })
    .refine((d) => d.password === d.confirm, { message: "Die Passwörter stimmen nicht überein", path: ["confirm"] })
    .safeParse(formObject(formData));
  if (!parsed.success) return fromZod(parsed.error);
  if (!(await verifyPassword(parsed.data.current, user.passwordHash)))
    return { error: "Das aktuelle Passwort stimmt nicht.", fieldErrors: { current: "Falsch" } };
  const active = await getActiveSession();
  await db.$transaction([
    db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(parsed.data.password) } }),
    // a stolen session must not outlive the password change
    db.session.deleteMany({ where: { userId: user.id, id: { not: active?.session.id ?? "" } } }),
  ]);
  await logActivity({ clubId: user.clubId, userId: user.id, action: "password_changed" });
  return { ok: "Passwort geändert. Alle anderen Sitzungen wurden abgemeldet." };
}

export async function regenerateCalendarToken() {
  await guarded(async () => {
    const user = await writer("club:manage");
    await db.club.update({ where: { id: user.clubId }, data: { calendarToken: crypto.randomUUID() } });
    await flash("Neuer Kalender-Link erstellt. Der alte funktioniert nicht mehr.");
  });
  revalidatePath("/einstellungen");
}

export async function updateMfaPolicy(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("club:manage");
    const policy = z.enum(["OPTIONAL", "BOARD", "ALL"]).safeParse(formData.get("mfaPolicy"));
    if (!policy.success) return { error: "Ungültige Auswahl." };
    await db.club.update({ where: { id: user.clubId }, data: { mfaPolicy: policy.data } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "settings_updated", detail: `Zwei-Faktor-Pflicht: ${policy.data}` });
    revalidatePath("/", "layout");
    return {
      ok:
        policy.data === "OPTIONAL"
          ? "Zwei-Faktor-Anmeldung ist freiwillig."
          : "Gespeichert. Betroffene Zugänge werden beim nächsten Seitenaufruf zur Einrichtung aufgefordert.",
    };
  } catch (e) {
    return handleError(e);
  }
}

/** Club admin resets the second factor of another login of the same club (lost phone). */
export async function resetUserMfa(formData: FormData) {
  await guarded(async () => {
    const user = await writer("club:manage");
    const targetId = String(formData.get("id"));
    if (targetId === user.id) {
      await flash("Deinen eigenen zweiten Faktor verwaltest du unter „Sicherheit“.", "error");
      return;
    }
    const target = await db.user.findFirst({ where: { id: targetId, clubId: user.clubId, isPlatformAdmin: false } });
    if (!target) return;
    // admins must not be able to strip each other's second factor; that is left to the platform admin
    if (target.role === "ADMIN") {
      await flash("Die Zwei-Faktor-Anmeldung eines Vereins-Admins kann nur der Plattform-Betreiber zurücksetzen.", "error");
      return;
    }
    await resetMfa(target.id, user);
    await flash(`Zwei-Faktor-Anmeldung von ${target.name} zurückgesetzt. Die Person wurde per E-Mail informiert.`);
  });
  revalidatePath("/einstellungen");
}

/** Optional features of the club (online application, groups, shifts, honours). */
export async function updateFeatures(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("club:manage");
    const parsed = z
      .object({
        features: z.array(z.enum(["BEITRITT", "GRUPPEN", "DIENSTPLAENE", "EHRUNGEN"])),
        joinIntro: zf.optText(2000),
      })
      .safeParse({ joinIntro: formData.get("joinIntro") ?? "", features: formData.getAll("features") });
    if (!parsed.success) return fromZod(parsed.error);
    const features = [...new Set(parsed.data.features)];
    await db.club.update({ where: { id: user.clubId }, data: { features, joinIntro: parsed.data.joinIntro } });
    await logActivity({
      clubId: user.clubId,
      userId: user.id,
      action: "settings_updated",
      detail: `Zusatzfunktionen: ${features.map((f) => FEATURE_LABELS[f]).join(", ") || "keine"}`,
    });
    revalidatePath("/", "layout");
    return { ok: "Zusatzfunktionen gespeichert." };
  } catch (e) {
    return handleError(e);
  }
}
