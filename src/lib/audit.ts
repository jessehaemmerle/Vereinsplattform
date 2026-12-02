import "server-only";
import { db } from "@/lib/db";
import { yearRange } from "@/lib/format";
import { InvoiceError } from "@/lib/errors";

/** Bookings of one year with the audit's verdict on each, plus the cash figures the report needs. */
export async function loadAudit(club: { id: string; openingBalance: unknown }, year: number) {
  const [audit, transactions, earlier] = await Promise.all([
    db.audit.findUnique({ where: { clubId_year: { clubId: club.id, year } } }),
    db.transaction.findMany({
      where: { clubId: club.id, date: yearRange(year) },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      include: { member: { select: { firstName: true, lastName: true } }, auditChecks: { where: { audit: { year } } } },
    }),
    db.transaction.groupBy({ by: ["type"], where: { clubId: club.id, date: { lt: yearRange(year).gte } }, _sum: { amount: true } }),
  ]);
  // sums straight from the database: ten years of bookings are not loaded just to add them up
  const before = (type: "EINNAHME" | "AUSGABE") => Math.round(Number(earlier.find((r) => r.type === type)?._sum.amount ?? 0) * 100);
  const opening = (Math.round(Number(club.openingBalance) * 100) + before("EINNAHME") - before("AUSGABE")) / 100;
  const income = transactions.filter((t) => t.type === "EINNAHME").reduce((s, t) => s + Math.round(Number(t.amount) * 100), 0) / 100;
  const expense = transactions.filter((t) => t.type === "AUSGABE").reduce((s, t) => s + Math.round(Number(t.amount) * 100), 0) / 100;
  const rows = transactions.map((t) => ({ ...t, check: t.auditChecks[0] ?? null }));
  const checked = rows.filter((r) => r.check?.state === "OK").length;
  const queries = rows.filter((r) => r.check?.state === "QUERY");
  return {
    audit,
    rows,
    figures: { opening, income, expense, closing: Math.round((opening + income - expense) * 100) / 100 },
    counts: { total: rows.length, checked, queries: queries.length, unanswered: queries.filter((r) => !r.check?.answer).length },
  };
}

/** The audit record of a year, created on the first action of an auditor. */
export async function ensureAudit(clubId: string, year: number) {
  return db.audit.upsert({ where: { clubId_year: { clubId, year } }, create: { clubId, year }, update: {} });
}

export function defaultResult(year: number, clubName: string) {
  return `Wir haben die Finanzgebarung des ${clubName} für das Rechnungsjahr ${year} geprüft. Grundlage waren das Kassabuch, die Kontoauszüge und die Belege.\n\nDie Einnahmen und Ausgaben sind ordnungsgemäß aufgezeichnet und durch Belege nachgewiesen. Die Mittel wurden statutengemäß verwendet. Es wurden keine ungewöhnlichen oder statutenwidrigen Ausgaben festgestellt.`;
}

/**
 * After the auditors closed a year, the books up to and including that year are frozen: a later change to an
 * earlier year would also shift the opening balance of the audited one, and the report would no longer match.
 * Returns the message for the user, or null while the dates are free.
 */
export async function auditClosed(clubId: string, ...dates: (Date | null | undefined)[]) {
  const years = dates.filter((d): d is Date => !!d).map((d) => d.getUTCFullYear());
  if (!years.length) return null;
  const closed = await db.audit.findFirst({
    where: { clubId, year: { gte: Math.min(...years) }, completedAt: { not: null } },
    orderBy: { year: "desc" },
    select: { year: true },
  });
  return closed
    ? `Das Jahr ${closed.year} ist von den Rechnungsprüfern abgeschlossen. Buchungen bis Ende ${closed.year} lassen sich erst ändern, wenn sie die Prüfung wieder öffnen.`
    : null;
}

/** Guard for every path that writes a booking: throws the message above while the year is closed. */
export async function assertBooksOpen(clubId: string, ...dates: (Date | null | undefined)[]) {
  const closed = await auditClosed(clubId, ...dates);
  if (closed) throw new InvoiceError(closed);
}
