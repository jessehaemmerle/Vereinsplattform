"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { formObject, fromZod, handleError, zf, type FormState } from "@/lib/form";
import { ensureAudit } from "@/lib/audit";
import { yearRange } from "@/lib/format";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";

const yearOf = (v: FormDataEntryValue | null) => {
  const year = Number(v);
  return Number.isInteger(year) && year > 1990 && year < 2200 ? year : null;
};

/** The auditor, the booking (of this club and year) and the open audit; null if any of it does not fit. */
async function context(formData: FormData) {
  const user = await writer("audit:write", "FINANZEN");
  const year = yearOf(formData.get("year"));
  if (!year) return null;
  const tx = await db.transaction.findFirst({ where: { id: String(formData.get("transactionId")), clubId: user.clubId, date: yearRange(year) } });
  if (!tx) return null;
  const audit = await ensureAudit(user.clubId, year);
  if (audit.completedAt) {
    await flash("Die Prüfung ist abgeschlossen. Öffne sie wieder, um etwas zu ändern.", "error");
    return null;
  }
  return { user, year, tx, audit };
}

/** Ticks a booking off as checked, or takes the tick back. */
export async function toggleChecked(formData: FormData) {
  let year = 0;
  await guarded(async () => {
    const c = await context(formData);
    if (!c) return;
    year = c.year;
    const existing = await db.auditCheck.findUnique({ where: { auditId_transactionId: { auditId: c.audit.id, transactionId: c.tx.id } } });
    if (existing?.state === "OK" && !existing.question) await db.auditCheck.delete({ where: { id: existing.id } });
    else if (existing?.state === "OK") await db.auditCheck.update({ where: { id: existing.id }, data: { state: "QUERY" } });
    else
      await db.auditCheck.upsert({
        where: { auditId_transactionId: { auditId: c.audit.id, transactionId: c.tx.id } },
        create: { auditId: c.audit.id, transactionId: c.tx.id, state: "OK", checkedBy: c.user.name },
        update: { state: "OK", checkedBy: c.user.name, checkedAt: new Date() },
      });
  });
  if (year) revalidatePath(`/pruefung/${year}`);
}

/** A question to the treasurer about one booking (missing receipt, unclear purpose …). */
export async function askQuestion(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const question = zf.text("Rückfrage", 2000).safeParse(formData.get("question"));
    if (!question.success) return { error: "Bitte die Rückfrage eingeben.", fieldErrors: { question: "Fehlt" } };
    const c = await context(formData);
    if (!c) return { error: "Buchung nicht gefunden oder Prüfung abgeschlossen." };
    await db.auditCheck.upsert({
      where: { auditId_transactionId: { auditId: c.audit.id, transactionId: c.tx.id } },
      create: { auditId: c.audit.id, transactionId: c.tx.id, state: "QUERY", question: question.data, checkedBy: c.user.name },
      update: { state: "QUERY", question: question.data, answer: null, answeredAt: null, checkedBy: c.user.name, checkedAt: new Date() },
    });
    await logActivity({ clubId: c.user.clubId, userId: c.user.id, action: "audit_query", detail: `${c.year}: ${c.tx.description ?? c.tx.category}` });
    revalidatePath(`/pruefung/${c.year}`);
    return { ok: "Rückfrage gespeichert. Der Kassier sieht sie in der Übersicht." };
  } catch (e) {
    return handleError(e);
  }
}

/** The treasurer answers a question of the auditors. */
export async function answerQuestion(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("finance:write", "FINANZEN");
    const answer = zf.text("Antwort", 2000).safeParse(formData.get("answer"));
    if (!answer.success) return { error: "Bitte eine Antwort eingeben.", fieldErrors: { answer: "Fehlt" } };
    const check = await db.auditCheck.findFirst({
      where: { id: String(formData.get("checkId")), audit: { clubId: user.clubId, completedAt: null } },
      include: { audit: true },
    });
    if (!check || check.state !== "QUERY") return { error: "Rückfrage nicht gefunden." };
    await db.auditCheck.update({ where: { id: check.id }, data: { answer: answer.data, answeredAt: new Date() } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "audit_answer", detail: String(check.audit.year) });
    revalidatePath(`/pruefung/${check.audit.year}`);
    return { ok: "Antwort gespeichert." };
  } catch (e) {
    return handleError(e);
  }
}

/** Marks every booking of the year without a question as checked. */
export async function checkAll(formData: FormData) {
  let year = 0;
  await guarded(async () => {
    const user = await writer("audit:write", "FINANZEN");
    const y = yearOf(formData.get("year"));
    if (!y) return;
    year = y;
    const audit = await ensureAudit(user.clubId, y);
    if (audit.completedAt) return;
    const open = await db.transaction.findMany({
      where: { clubId: user.clubId, date: yearRange(y), auditChecks: { none: { auditId: audit.id } } },
      select: { id: true },
    });
    await db.auditCheck.createMany({
      data: open.map((t) => ({ auditId: audit.id, transactionId: t.id, state: "OK" as const, checkedBy: user.name })),
      skipDuplicates: true,
    });
    await flash(`${open.length} Buchungen als geprüft markiert.`);
  });
  if (year) revalidatePath(`/pruefung/${year}`);
}

/** Closes the audit with the report text and the recommendation on the board's discharge. */
export async function completeAudit(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("audit:write", "FINANZEN");
    const year = yearOf(formData.get("year"));
    if (!year) return { error: "Ungültiges Jahr." };
    const parsed = z
      .object({ auditors: zf.text("Prüfer", 300), result: zf.text("Prüfergebnis", 10_000), discharge: z.enum(["ja", "nein"], { error: "Bitte wählen" }) })
      .safeParse(formObject(formData));
    if (!parsed.success) return fromZod(parsed.error);
    const audit = await ensureAudit(user.clubId, year);
    if (audit.completedAt) return { error: "Die Prüfung ist schon abgeschlossen." };
    const unanswered = await db.auditCheck.count({ where: { auditId: audit.id, state: "QUERY", answer: null } });
    if (unanswered) return { error: `Es ${unanswered === 1 ? "ist noch 1 Rückfrage" : `sind noch ${unanswered} Rückfragen`} unbeantwortet.` };
    await db.audit.update({
      where: { id: audit.id },
      data: { auditors: parsed.data.auditors, result: parsed.data.result, discharge: parsed.data.discharge === "ja", completedAt: new Date() },
    });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "audit_completed", detail: String(year) });
    revalidatePath(`/pruefung/${year}`);
    return { ok: "Prüfung abgeschlossen. Den Prüfbericht kannst du jetzt als PDF herunterladen." };
  } catch (e) {
    return handleError(e);
  }
}

export async function reopenAudit(formData: FormData) {
  let year = 0;
  await guarded(async () => {
    const user = await writer("audit:write", "FINANZEN");
    const y = yearOf(formData.get("year"));
    if (!y) return;
    year = y;
    await db.audit.updateMany({ where: { clubId: user.clubId, year: y }, data: { completedAt: null } });
    await logActivity({ clubId: user.clubId, userId: user.id, action: "audit_reopened", detail: String(y) });
    await flash("Prüfung wieder geöffnet.");
  });
  if (year) revalidatePath(`/pruefung/${year}`);
}
