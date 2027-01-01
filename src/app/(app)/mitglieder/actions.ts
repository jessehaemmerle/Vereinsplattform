"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, type ClubFeature } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { writer, guarded } from "@/lib/guard";
import { fromZod, handleError, formObject, safePath, zf, type FormState } from "@/lib/form";
import { assertMemberCapacity } from "@/lib/license";
import { parseMemberCsv } from "@/lib/member-csv";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";
import { trySendMail } from "@/lib/mail";
import { issueToken } from "@/lib/tokens";
import { clubUrl } from "@/lib/hosts";
import { mailBrand } from "@/lib/branding";
import { startMailing } from "@/lib/mailing";
import { formatDate, viennaDay } from "@/lib/format";
import { bookFeePayment, markPaid, revertFeePayment } from "@/lib/invoices";
import { canStartNextFeeYear, currentFeeYear, earliestFeeDate } from "@/lib/fee-year";
import { mandateReference } from "@/lib/sepa";
import { memberSchema } from "./schema";

/** Group membership from the member form (only when the form showed the groups). */
async function syncGroups(club: { id: string; features: ClubFeature[] }, memberId: string, formData: FormData) {
  if (formData.get("groupsShown") !== "1" || !club.features.includes("GRUPPEN")) return;
  const wanted = await db.group.findMany({ where: { clubId: club.id, id: { in: formData.getAll("groups").map(String) } }, select: { id: true } });
  const keep = wanted.map((g) => g.id);
  await db.$transaction([
    db.groupMember.deleteMany({ where: { memberId, groupId: { notIn: keep } } }),
    db.groupMember.createMany({ data: keep.map((groupId) => ({ groupId, memberId })), skipDuplicates: true }),
  ]);
}

type SepaInput = { sepaIban: string | null; sepaBic: string | null; sepaHolder: string | null; sepaMandateDate: Date | null };

/**
 * Mandate fields from the member form. A new IBAN counts as a new mandate (new reference, so the next
 * collection is a first one); removing the IBAN ends the mandate.
 */
function sepaChanges(existing: { id: string; sepaIban: string | null; sepaMandateRef: string | null }, input: SepaInput): Prisma.MemberUncheckedUpdateInput {
  if (!input.sepaIban) {
    return existing.sepaIban ? { sepaIban: null, sepaBic: null, sepaHolder: null, sepaMandateRef: null, sepaMandateDate: null, sepaMandateOnline: false } : {};
  }
  const changed = input.sepaIban !== existing.sepaIban;
  return {
    sepaIban: input.sepaIban,
    sepaBic: input.sepaBic,
    sepaHolder: input.sepaHolder,
    sepaMandateDate: input.sepaMandateDate ?? viennaDay(),
    ...(changed || !existing.sepaMandateRef ? { sepaMandateRef: mandateReference(existing.id), sepaMandateOnline: false } : {}),
  };
}

function isUniqueViolation(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

export async function saveMember(memberId: string | null, _: FormState, formData: FormData): Promise<FormState> {
  let id = memberId;
  let openLoans: string[] = [];
  try {
    const user = await writer("members:write", "MITGLIEDER");
    const parsed = memberSchema.safeParse({ birthdayMail: "false", ...formObject(formData) });
    if (!parsed.success) return fromZod(parsed.error);
    const { sepaIban, sepaBic, sepaHolder, sepaMandateDate, ...rest } = parsed.data;
    const data: typeof rest & Prisma.MemberUncheckedUpdateInput = rest;
    if (data.feeCategoryId) {
      // a category decides the amount
      const category = await db.feeCategory.findFirst({ where: { id: data.feeCategoryId, clubId: user.clubId } });
      if (!category) return { error: "Beitragskategorie nicht gefunden.", fieldErrors: { feeCategoryId: "Nicht gefunden" } };
      data.fee = Number(category.amount);
    }
    if (memberId) {
      const existing = await db.member.findFirst({ where: { id: memberId, clubId: user.clubId }, include: { user: true } });
      if (!existing) return { error: "Mitglied nicht gefunden." };
      Object.assign(data, sepaChanges(existing, { sepaIban, sepaBic, sepaHolder, sepaMandateDate }));
      const emailChanged = existing.email !== data.email;
      // The login email of a board account must never be changed from here (account takeover via password reset).
      if (emailChanged && existing.user && existing.user.role !== "MITGLIED" && existing.user.id !== user.id) {
        return { error: "Diese Person hat einen Vorstandszugang. Ihre E-Mail-Adresse kann nur sie selbst ändern.", fieldErrors: { email: "Gesperrt" } };
      }
      // someone who had left takes a place again
      if (existing.status === "AUSGETRETEN" && data.status !== "AUSGETRETEN") await assertMemberCapacity(user.clubId);
      await db.$transaction(async (tx) => {
        await tx.member.update({ where: { id: memberId }, data });
        if (emailChanged && existing.userId) {
          await tx.user.update({ where: { id: existing.userId }, data: { email: data.email } });
          // invalidate links that were sent to the old address
          await tx.token.deleteMany({ where: { userId: existing.userId, usedAt: null } });
        }
      });
      await syncGroups(user.club, memberId, formData);
      await logActivity({ clubId: user.clubId, userId: user.id, action: "member_updated", detail: `${data.firstName} ${data.lastName}` });
      // The login address changed from the board's side: tell the old address, so nobody can quietly take over a member login.
      if (emailChanged && existing.user?.passwordHash) {
        await trySendMail({
          to: existing.email,
          subject: `Deine Anmelde-Adresse beim ${user.club.name} wurde geändert`,
          text: `Hallo ${existing.firstName},\n\n${user.name} hat deine E-Mail-Adresse beim ${user.club.name} auf ${data.email} geändert. Mit der neuen Adresse meldest du dich ab jetzt an.\n\nWenn das nicht stimmt, melde dich bitte beim Vorstand${user.club.email ? ` (${user.club.email})` : ""}.`,
          brand: mailBrand(user.club),
        });
      }
      if (data.status === "AUSGETRETEN" && existing.status !== "AUSGETRETEN") {
        // leaving ends the member area at once and frees the helper places the person still held
        await db.$transaction([
          db.shiftSignup.deleteMany({ where: { memberId, shift: { startsAt: { gt: new Date() } } } }),
          ...(existing.user?.role === "MITGLIED"
            ? [db.session.deleteMany({ where: { userId: existing.user.id } }), db.pushSubscription.deleteMany({ where: { userId: existing.user.id } })]
            : []),
        ]);
      }
      if (data.status === "AUSGETRETEN") {
        const loans = await db.loan.findMany({ where: { memberId, returnedAt: null }, include: { item: true } });
        openLoans = loans.map((l) => l.item.name + (l.item.identifier ? ` Nr. ${l.item.identifier}` : ""));
      }
    } else {
      await assertMemberCapacity(user.clubId, data.status === "AUSGETRETEN" ? 0 : 1);
      const created = await db.member.create({ data: { ...rest, clubId: user.clubId } });
      const sepa = sepaChanges(created, { sepaIban, sepaBic, sepaHolder, sepaMandateDate });
      if (Object.keys(sepa).length) await db.member.update({ where: { id: created.id }, data: sepa });
      id = created.id;
      await syncGroups(user.club, created.id, formData);
      await logActivity({ clubId: user.clubId, userId: user.id, action: "member_created", detail: `${data.firstName} ${data.lastName}` });
    }
  } catch (e) {
    if (isUniqueViolation(e))
      return { error: "Diese E-Mail-Adresse ist bereits bei einem anderen Mitglied hinterlegt.", fieldErrors: { email: "Bereits vergeben" } };
    return handleError(e);
  }
  if (openLoans.length) await flash(`Gespeichert. Achtung: hat noch ${openLoans.join(", ")} – bitte zurückholen.`, "error");
  else await flash(memberId ? "Änderungen gespeichert." : "Mitglied angelegt.");
  revalidatePath("/mitglieder");
  redirect(`/mitglieder/${id}`);
}

export async function deleteMember(formData: FormData) {
  const id = String(formData.get("id"));
  await guarded(async () => {
    const user = await writer("members:write", "MITGLIEDER");
    const member = await db.member.findFirst({ where: { id, clubId: user.clubId } });
    if (!member) return;
    await db.$transaction(async (tx) => {
      await tx.member.delete({ where: { id } });
      if (member.userId) await tx.user.deleteMany({ where: { id: member.userId, role: "MITGLIED" } });
    });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "member_deleted", detail: `${member.firstName} ${member.lastName}` });
    await flash("Mitglied gelöscht. Seine Buchungen bleiben in den Finanzen erhalten.");
  });
  revalidatePath("/mitglieder");
  redirect("/mitglieder");
}

/**
 * The day a fee payment is booked for: today, or the day the board enters (the money came in on Friday,
 * the account is checked on Monday). A real date, not in the future and not before the year ahead of the fee year.
 */
function feePaidOn(raw: FormDataEntryValue | null, feeYear: number): Date | string {
  const today = viennaDay();
  if (raw === null || raw === "") return today;
  const text = String(raw);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00Z`) : null;
  // "2026-02-31" must not quietly become the 3rd of March
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== text) return "Das Buchungsdatum ist kein gültiger Tag.";
  if (day.getTime() > today.getTime()) return "Das Buchungsdatum liegt in der Zukunft.";
  if (day.getTime() < earliestFeeDate(feeYear).getTime())
    return `Das Buchungsdatum liegt zu weit zurück: für den Beitrag ${feeYear} frühestens der ${formatDate(earliestFeeDate(feeYear))}.`;
  return day;
}

/**
 * Marks this year's fee as paid (books the income, on the day given) or reverts it (removes the automatic booking).
 */
export async function toggleFee(formData: FormData) {
  const id = String(formData.get("id"));
  const back = String(formData.get("back") ?? `/mitglieder/${id}`);
  await guarded(async () => {
    const user = await writer("fees:write", "MITGLIEDER");
    const member = await db.member.findFirst({ where: { id, clubId: user.clubId } });
    if (!member) return;
    const year = currentFeeYear(user.club);
    const issuer = { kind: "club" as const, club: user.club };
    const paid = member.feePaidYear === year;
    // the button says what it does; if the fee changed since the page was loaded (bank import, a colleague), nothing happens
    const want = formData.get("want");
    if ((want === "pay" && paid) || (want === "revert" && !paid)) {
      await flash(paid ? `Der Beitrag ${year} wurde inzwischen schon verbucht.` : `Der Beitrag ${year} ist bereits offen.`, "error");
      return;
    }
    if (paid) {
      // also reopens a fee invoice that was paid with it
      await revertFeePayment(issuer, id, year);
      await flash(`Beitrag ${year} für ${member.firstName} ${member.lastName} wieder auf offen gesetzt.`);
    } else {
      const paidOn = feePaidOn(formData.get("date"), year);
      if (typeof paidOn === "string") {
        await flash(paidOn, "error");
        return;
      }
      // an open fee invoice is settled together with the fee
      const invoice = await db.invoice.findFirst({
        where: { issuerClubId: user.clubId, recipientMemberId: id, feeYear: year, kind: "INVOICE", status: "ISSUED" },
      });
      if (invoice) await markPaid(issuer, invoice.id, paidOn);
      else await db.$transaction((tx) => bookFeePayment(tx, user.clubId, id, year, Math.round(Number(member.fee) * 100), paidOn, null));
      const when = paidOn.getTime() === viennaDay().getTime() ? "" : ` mit Datum ${formatDate(paidOn)}`;
      await flash(invoice ? `Beitrag ${year}${when} verbucht, Rechnung ${invoice.number} als bezahlt markiert.` : `Beitrag ${year}${when} verbucht.`);
    }
    await logActivity({ clubId: user.clubId, userId: user.id, action: "fee_toggled", detail: `${member.firstName} ${member.lastName}` });
  });
  revalidatePath("/mitglieder");
  revalidatePath("/finanzen");
  redirect(safePath(back, `/mitglieder/${id}`));
}

/**
 * Closes the fee year by starting the next one: every fee shows as open again for the new year. This never
 * happens by itself. Nothing is deleted – payments and invoices of the old year stay in the cash book and
 * under invoices.
 */
export async function startFeeYear(formData: FormData) {
  const back = String(formData.get("back") ?? "/mitglieder");
  await guarded(async () => {
    const user = await writer("fees:write", "MITGLIEDER");
    const expected = Number(formData.get("year"));
    const year = currentFeeYear(user.club);
    // a double click or a stale page must not skip a year
    if (!canStartNextFeeYear(user.club) || expected !== year + 1) {
      await flash(`Das Beitragsjahr ${year} läuft bereits.`, "error");
      return;
    }
    await db.club.update({ where: { id: user.clubId }, data: { feeYear: year + 1, feeYearStartedAt: new Date() } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "fee_year_started", detail: String(year + 1) });
    await flash(`Beitragsjahr ${year + 1} begonnen. Alle Beiträge stehen für ${year + 1} auf offen, die Zahlungen von ${year} bleiben erhalten.`);
  });
  revalidatePath("/", "layout");
  redirect(safePath(back, "/mitglieder"));
}

/** Takes the start of the fee year back (a payment for the old year turned up), as long as nothing was paid or invoiced for the new year yet. */
export async function revertFeeYear(formData: FormData) {
  const back = String(formData.get("back") ?? "/mitglieder");
  await guarded(async () => {
    const user = await writer("fees:write", "MITGLIEDER");
    if (!user.club.feeYearStartedAt) return;
    const year = currentFeeYear(user.club);
    const [payments, invoices] = await Promise.all([
      db.transaction.count({ where: { clubId: user.clubId, feeYear: year } }),
      db.invoice.count({ where: { issuerClubId: user.clubId, feeYear: year, status: { not: "CANCELLED" } } }),
    ]);
    if (payments || invoices) {
      await flash(
        `Für ${year} gibt es schon ${payments} Beitragszahlung(en) und ${invoices} Beitragsrechnung(en). Zum Zurücksetzen erst diese löschen bzw. stornieren.`,
        "error",
      );
      return;
    }
    // one step back only: the year before that was not started in this sitting
    await db.club.update({ where: { id: user.clubId }, data: { feeYear: year - 1, feeYearStartedAt: null } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "fee_year_reverted", detail: String(year - 1) });
    await flash(`Zurück auf das Beitragsjahr ${year - 1}.`);
  });
  revalidatePath("/", "layout");
  redirect(safePath(back, "/mitglieder"));
}

export async function importMembers(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("members:write", "MITGLIEDER");
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "Bitte wähle eine CSV-Datei aus." };
    if (file.size > 2 * 1024 * 1024) return { error: "Die Datei ist größer als 2 MB." };
    const { rows, errors } = parseMemberCsv(await file.text());
    const existing = new Set((await db.member.findMany({ where: { clubId: user.clubId }, select: { email: true } })).map((m) => m.email));
    const seen = new Set<string>();
    const fresh = rows.filter((r) => {
      if (existing.has(r.email) || seen.has(r.email)) return false;
      seen.add(r.email);
      return true;
    });
    if (fresh.length) await assertMemberCapacity(user.clubId, fresh.filter((r) => r.status !== "AUSGETRETEN").length);
    await db.member.createMany({ data: fresh.map((r) => ({ ...r, clubId: user.clubId })), skipDuplicates: true });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "members_imported", detail: `${fresh.length} importiert` });
    revalidatePath("/mitglieder");
    const skipped = rows.length - fresh.length;
    const parts = [`${fresh.length} Mitglieder importiert.`];
    if (skipped) parts.push(`${skipped} übersprungen, weil die E-Mail schon vorhanden ist.`);
    if (errors.length)
      return { ok: parts.join(" "), error: `${errors.length} Zeilen fehlerhaft: ${errors.slice(0, 5).join("; ")}${errors.length > 5 ? " …" : ""}` };
    return { ok: parts.join(" ") };
  } catch (e) {
    return handleError(e);
  }
}

/** Sends the member a link to set up their self-service login. */
export async function inviteMember(formData: FormData) {
  const id = String(formData.get("id"));
  await guarded(async () => {
    const user = await writer("members:write", "MITGLIEDER");
    const member = await db.member.findFirst({ where: { id, clubId: user.clubId }, include: { user: true, club: true } });
    if (!member) return;
    let account = member.user;
    if (account && (account.role !== "MITGLIED" || account.passwordHash || account.email !== member.email)) {
      await flash("Diese Person hat bereits einen Zugang. Sie kann „Passwort vergessen“ verwenden.", "error");
      return;
    }
    if (!account) {
      const clash = await db.user.findUnique({ where: { clubId_email: { clubId: user.clubId, email: member.email } } });
      if (clash && (clash.role !== "MITGLIED" || clash.passwordHash)) {
        await flash("Für diese E-Mail-Adresse gibt es bereits einen Zugang. Die Person kann „Passwort vergessen“ verwenden.", "error");
        return;
      }
      account = clash
        ? await db.user.update({ where: { id: clash.id }, data: { member: { connect: { id } } } })
        : await db.user.create({
            data: { email: member.email, name: `${member.firstName} ${member.lastName}`, role: "MITGLIED", clubId: user.clubId, member: { connect: { id } } },
          });
    }
    const token = await issueToken(account.id, "MEMBER_ACTIVATION");
    const sent = await trySendMail({
      to: member.email,
      subject: `Einladung in den Mitgliederbereich des ${member.club.name}`,
      text: `Hallo ${member.firstName},\n\ndu kannst ab sofort den Mitgliederbereich des ${member.club.name} nutzen. Lege über diesen Link dein Passwort fest:\n${clubUrl(member.club.slug, `/passwort/${token}`)}\n\nDer Link ist drei Tage gültig.`,
      brand: mailBrand(member.club),
    });
    await flash(
      sent ? `Einladung an ${member.email} gesendet.` : "Die E-Mail konnte nicht gesendet werden – bitte den Mailversand (SMTP) prüfen.",
      sent ? "success" : "error",
    );
  });
  redirect(`/mitglieder/${id}`);
}

export async function messageMember(memberId: string, _: FormState, formData: FormData): Promise<FormState> {
  let pending = false;
  try {
    const user = await writer("mail:send", "KOMMUNIKATION");
    const parsed = z.object({ subject: zf.text("Betreff", 200), body: zf.text("Nachricht", 20_000) }).safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    const member = await db.member.findFirst({ where: { id: memberId, clubId: user.clubId } });
    if (!member) return { error: "Mitglied nicht gefunden." };
    const values = { vorname: member.firstName, nachname: member.lastName, verein: user.club.name };
    // through the same log as a circular: the list of messages shows it, and a failed one can be sent again from there
    const result = await startMailing(user.club, {
      senderId: user.id,
      kind: "SINGLE",
      subject: parsed.data.subject,
      body: parsed.data.body,
      replyTo: user.club.email ?? user.email,
      recipients: [{ memberId: member.id, email: member.email, name: `${member.firstName} ${member.lastName}`, values }],
    });
    if (result.failed) return { error: "Die E-Mail konnte nicht gesendet werden – bitte den Mailversand (SMTP) prüfen." };
    pending = !result.done;
  } catch (e) {
    return handleError(e);
  }
  await flash(pending ? "Die Nachricht geht gerade hinaus." : "Nachricht gesendet.");
  redirect(`/mitglieder/${memberId}`);
}
