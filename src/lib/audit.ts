import "server-only";
import { db } from "@/lib/db";
import { balance } from "@/lib/finance";

export const yearRange = (year: number) => ({ gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) });

/** Bookings of one year with the audit's verdict on each, plus the cash figures the report needs. */
export async function loadAudit(club: { id: string; openingBalance: unknown }, year: number) {
  const [audit, transactions, before] = await Promise.all([
    db.audit.findUnique({ where: { clubId_year: { clubId: club.id, year } } }),
    db.transaction.findMany({
      where: { clubId: club.id, date: yearRange(year) },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      include: { member: { select: { firstName: true, lastName: true } }, auditChecks: { where: { audit: { year } } } },
    }),
    db.transaction.findMany({
      where: { clubId: club.id, date: { lt: yearRange(year).gte } },
      select: { type: true, amount: true, date: true, category: true },
    }),
  ]);
  const opening = balance(before, club.openingBalance);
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

/** After the auditors closed a year its manual bookings are frozen, so the report keeps matching the books. */
export async function auditClosed(clubId: string, ...dates: Date[]) {
  const years = [...new Set(dates.map((d) => d.getUTCFullYear()))];
  const closed = await db.audit.findFirst({ where: { clubId, year: { in: years }, completedAt: { not: null } }, select: { year: true } });
  return closed
    ? `Das Jahr ${closed.year} ist von den Rechnungsprüfern abgeschlossen. Änderungen sind erst möglich, wenn sie die Prüfung wieder öffnen.`
    : null;
}
