"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { Club, User } from "@prisma/client";
import { db } from "@/lib/db";
import {
  createSession,
  destroySession,
  getActiveSession,
  getCurrentUser,
  hashPassword,
  homeFor,
  requireUser,
  usablePasskeys,
  verifyPassword,
} from "@/lib/auth";
import { fromZod, zf, type FormState, safePath } from "@/lib/form";
import { rateLimit, releaseRateLimit, resetRateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/client-ip";
import { findValidToken, issueToken } from "@/lib/tokens";
import { trySendMail } from "@/lib/mail";
import { mailBrand } from "@/lib/branding";
import { adminUrl, clubUrl } from "@/lib/hosts";
import { getTenant } from "@/lib/tenant";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { oneTimePasswordExpired } from "@/lib/initial-password";

/** A login belongs to exactly one host: its club's subdomain, or the admin host for platform admins. */
async function belongsHere(user: Pick<User, "clubId" | "isPlatformAdmin">) {
  const tenant = await getTenant();
  if (tenant.kind === "admin") return user.isPlatformAdmin;
  if (tenant.kind === "club") return !!tenant.club && user.clubId === tenant.club.id;
  return false;
}

/**
 * The login for this address on this host. An address is unique within a club, not across the platform: the same
 * person can have a login in several clubs, each with its own password and second factor. So every lookup by
 * address starts from the host the request came to, and never reaches into another club.
 */
async function loginHere(email: string) {
  const tenant = await getTenant();
  if (tenant.kind === "admin") {
    return db.user.findFirst({ where: { email, isPlatformAdmin: true }, include: { member: true }, orderBy: { createdAt: "asc" } });
  }
  if (tenant.kind === "club" && tenant.club) {
    return db.user.findUnique({ where: { clubId_email: { clubId: tenant.club.id, email } }, include: { member: true } });
  }
  return null;
}

/** Part of the rate-limit keys: failed attempts at one club must not lock the same address out at another. */
async function hostKey() {
  const tenant = await getTenant();
  return tenant.kind === "club" ? (tenant.club?.id ?? "unknown") : tenant.kind;
}

export async function login(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.object({ email: zf.email(), password: z.string().min(1, "Passwort fehlt") }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fromZod(parsed.error);
  const { email, password } = parsed.data;
  const ip = await clientIp();
  const host = await hostKey();
  // Only failed attempts count. Per IP and address; per address across IPs (guessing from many machines);
  // per IP across addresses (trying one password on many accounts). Every attempt is counted before the
  // password is checked and taken back on success: counting afterwards would let a burst of parallel
  // requests all pass the check while the slow hash comparison is still running.
  const limits: [string, number, number][] = [
    [`login:${ip}:${host}:${email}`, 8, 15 * 60_000],
    [`login-mail:${host}:${email}`, 30, 60 * 60_000],
    [`login-ip:${ip}`, 60, 15 * 60_000],
  ];
  const allowed = limits.map(([key, limit, windowMs]) => rateLimit(key, limit, windowMs));
  if (allowed.includes(false)) return { error: "Zu viele Anmeldeversuche. Bitte warte 15 Minuten." };
  const user = await loginHere(email);
  const valid = await verifyPassword(password, user?.passwordHash ?? null);
  // same message for "wrong password" and "account of another club" – no information about other tenants
  if (!user || !valid || !(await belongsHere(user))) return { error: "E-Mail oder Passwort stimmen nicht." };
  if (user.role === "MITGLIED" && user.member?.status === "AUSGETRETEN") return { error: "Dieser Mitgliedszugang ist nicht mehr aktiv." };
  if (oneTimePasswordExpired(user)) return { error: "Dieses Einmal-Passwort ist abgelaufen. Bitte beim Plattform-Betreiber ein neues anfordern." };
  resetRateLimit(limits[0][0]);
  releaseRateLimit(limits[1][0]);
  releaseRateLimit(limits[2][0]);
  // the one-time password has been used: no longer shown in the admin console
  if (user.oneTimePasswordEnc) await db.user.update({ where: { id: user.id }, data: { oneTimePasswordEnc: null } });
  const next = formData.get("next");
  const target = safePath(next, homeFor(user));
  if (user.totpEnabledAt || (await usablePasskeys(user.id)) > 0) {
    await createSession(user.id, { mfaPending: true });
    redirect(`/login/mfa?next=${encodeURIComponent(target)}`);
  }
  await createSession(user.id);
  await logActivity({ clubId: user.clubId, userId: user.id, action: "login" });
  redirect(target);
}

export async function logout() {
  const user = await getCurrentUser();
  await destroySession();
  // leaving a club the admin was acting in brings them back to the platform administration
  if (user?.impersonating) redirect(adminUrl(`/admin/vereine/${user.clubId}`));
  redirect("/login");
}

export async function requestPasswordReset(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.object({ email: zf.email() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fromZod(parsed.error);
  const ok = { ok: "Wenn ein Zugang mit dieser Adresse existiert, ist ein Link zum Zurücksetzen unterwegs. Er ist zwei Stunden gültig." };
  // per caller and per address: nobody can flood someone else's inbox with reset mails
  if (!rateLimit(`reset:${await clientIp()}`, 5) || !rateLimit(`reset-mail:${await hostKey()}:${parsed.data.email}`, 3, 60 * 60_000)) return ok;
  const tenant = await getTenant();
  // only the login of this host: the same address may have another one in another club, which stays untouched
  const user = await loginHere(parsed.data.email);
  const here = !!user && (await belongsHere(user));
  // After the response: the answer then takes the same time whether the address exists or not.
  after(async () => {
    if (!user || !here) return;
    const token = await issueToken(user.id, "PASSWORD_RESET");
    const club = tenant.kind === "club" ? tenant.club : null;
    const link = club ? clubUrl(club.slug, `/passwort/${token}`) : adminUrl(`/passwort/${token}`);
    await trySendMail({
      to: user.email,
      subject: "Passwort zurücksetzen",
      text: `Hallo ${user.name},\n\nüber diesen Link legst du ein neues Passwort fest:\n${link}\n\nDer Link ist zwei Stunden gültig. Wenn du das nicht angefordert hast, kannst du diese E-Mail ignorieren.`,
      brand: club ? mailBrand(club) : null,
    });
  });
  return ok;
}

export async function setPassword(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = z
    .object({ token: z.string().min(10), password: zf.password(), confirm: z.string() })
    .refine((d) => d.password === d.confirm, { message: "Die Passwörter stimmen nicht überein", path: ["confirm"] })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fromZod(parsed.error);
  const token = await findValidToken(parsed.data.token);
  if (!token || !(await belongsHere(token.user))) return { error: "Dieser Link ist abgelaufen oder wurde schon verwendet. Fordere einen neuen an." };
  // someone who left the club must not get back in through a reset link
  if (token.user.role === "MITGLIED" && (await db.member.findFirst({ where: { userId: token.userId, status: "AUSGETRETEN" }, select: { id: true } })))
    return { error: "Dieser Mitgliedszugang ist nicht mehr aktiv." };
  await db.$transaction([
    db.user.update({
      where: { id: token.userId },
      data: { passwordHash: await hashPassword(parsed.data.password), mustChangePassword: false, oneTimePasswordEnc: null, oneTimePasswordExp: null },
    }),
    db.token.update({ where: { id: token.id }, data: { usedAt: new Date() } }),
    db.session.deleteMany({ where: { userId: token.userId } }),
  ]);
  await flash("Passwort gespeichert.");
  // a password reset must not bypass the second factor
  if (token.user.totpEnabledAt || (await usablePasskeys(token.userId)) > 0) {
    await createSession(token.userId, { mfaPending: true });
    redirect(`/login/mfa?next=${encodeURIComponent(homeFor(token.user))}`);
  }
  await createSession(token.userId);
  redirect(homeFor(token.user));
}

/** Member self-service on the club's subdomain: a member already recorded by the club requests an activation link. */
export async function requestMemberAccess(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = z.object({ email: zf.email() }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fromZod(parsed.error);
  const ok = {
    ok: "Danke! Wenn deine Adresse beim Verein hinterlegt ist, bekommst du gleich eine E-Mail mit einem Link zum Festlegen deines Passworts.",
  };
  const tenant = await getTenant();
  if (tenant.kind !== "club" || !tenant.club) return { error: "Bitte öffne die Seite über die Adresse deines Vereins." };
  if (!rateLimit(`member-access:${await clientIp()}`, 5)) return ok;
  const club = tenant.club;
  // After the response: the answer then takes the same time whether the address belongs to a member or not.
  after(() => sendMemberAccess(club, parsed.data.email).catch((e) => console.error("[auth] Zugangsanforderung fehlgeschlagen", e)));
  return ok;
}

async function sendMemberAccess(club: Club, email: string) {
  const member = await db.member.findFirst({
    where: { clubId: club.id, email: email, status: { not: "AUSGETRETEN" } },
    include: { user: true },
  });
  if (!member) return;

  let user = member.user;
  if (!user) {
    const existing = await db.user.findUnique({ where: { clubId_email: { clubId: member.clubId, email: member.email } } });
    if (existing) {
      // Address already has a login in this club (e.g. a board account). Never issue a token for it here – "Passwort vergessen" covers that.
      await db.member.update({ where: { id: member.id }, data: { userId: existing.id } });
      return;
    }
    user = await db.user.create({
      data: {
        email: member.email,
        name: `${member.firstName} ${member.lastName}`,
        role: "MITGLIED",
        clubId: member.clubId,
        member: { connect: { id: member.id } },
      },
    });
  }
  // only first-time activation of a plain member login, and only to the login's own address
  if (user.role !== "MITGLIED" || user.passwordHash || user.email !== member.email) return;
  const token = await issueToken(user.id, "MEMBER_ACTIVATION");
  await trySendMail({
    to: user.email,
    subject: `Dein Zugang beim ${club.name}`,
    text: `Hallo ${member.firstName},\n\nüber diesen Link legst du dein Passwort für den Mitgliederbereich des ${club.name} fest:\n${clubUrl(club.slug, `/passwort/${token}`)}\n\nDer Link ist drei Tage gültig.`,
    brand: mailBrand(club),
  });
  await logActivity({ clubId: member.clubId, userId: user.id, action: "member_access_requested" });
}

/** First login with a one-time password: the person replaces it with their own. */
export async function changeInitialPassword(_: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser({ allowPasswordChange: true, allowMfaSetup: true });
  if (!user.passwordChangeRequired) redirect(homeFor(user));
  const parsed = z
    .object({ password: zf.password(), confirm: z.string() })
    .refine((d) => d.password === d.confirm, { message: "Die Passwörter stimmen nicht überein", path: ["confirm"] })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fromZod(parsed.error);
  if (await verifyPassword(parsed.data.password, user.passwordHash)) {
    return { error: "Bitte ein eigenes, neues Passwort wählen.", fieldErrors: { password: "Gleich wie das Einmal-Passwort" } };
  }
  const active = await getActiveSession();
  await db.$transaction([
    db.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(parsed.data.password), mustChangePassword: false, oneTimePasswordEnc: null, oneTimePasswordExp: null },
    }),
    // whoever else signed in with the one-time password is signed out
    db.session.deleteMany({ where: { userId: user.id, id: { not: active?.session.id ?? "" } } }),
  ]);
  await logActivity({ clubId: user.clubId, userId: user.id, action: "initial_password_changed" });
  await flash("Passwort gespeichert. Ab jetzt meldest du dich damit an.");
  redirect(homeFor(user));
}
