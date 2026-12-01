import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { apiUser, forbidden } from "@/lib/api-auth";
import { yearRange } from "@/lib/audit";
import { budgetTotals, compareBudget } from "@/lib/budget";
import { formatDateTime, formatEur, viennaYear } from "@/lib/format";
import { renderReport, type Section } from "@/lib/pdf";
import { clubPdfBrand } from "@/lib/pdf-brand";

/** Budget as PDF, e.g. for the general meeting (Budgetvorschau or plan-actual comparison). */
export async function GET(req: NextRequest) {
  const user = await apiUser("finance:read", "FINANZEN");
  if (!user) return forbidden();
  const year = Number(req.nextUrl.searchParams.get("jahr")) || viennaYear();
  const [lines, txs] = await Promise.all([
    db.budgetLine.findMany({ where: { clubId: user.clubId, year } }),
    db.transaction.findMany({ where: { clubId: user.clubId, date: yearRange(year) }, select: { type: true, category: true, amount: true } }),
  ]);
  const rows = compareBudget(lines, txs);
  const totals = budgetTotals(rows);
  const withActual = txs.length > 0;
  const columns = withActual
    ? [
        { header: "Kategorie", width: 200 },
        { header: "Plan", width: 100, align: "right" as const },
        { header: "Ist", width: 100, align: "right" as const },
        { header: "Abweichung", width: 99, align: "right" as const },
      ]
    : [
        { header: "Kategorie", width: 349 },
        { header: "Plan", width: 150, align: "right" as const },
      ];
  const section = (type: "EINNAHME" | "AUSGABE", title: string, total: { plan: number; actual: number }): Section => ({
    title,
    columns,
    rows: rows
      .filter((r) => r.type === type)
      .map((r) =>
        withActual
          ? [r.category, formatEur(r.plan), formatEur(r.actual), `${r.diff < 0 ? "-" : r.diff > 0 ? "+" : ""}${formatEur(Math.abs(r.diff))}`]
          : [r.category, formatEur(r.plan)],
      ),
    footer: withActual ? ["Summe", formatEur(total.plan), formatEur(total.actual), ""] : ["Summe", formatEur(total.plan)],
  });
  const pdf = await renderReport({
    title: withActual ? `Budget ${year}: Plan und Ist` : `Budget ${year}`,
    subtitle: `${user.club.name} · erstellt am ${formatDateTime(new Date())}`,
    summary: [
      ["Geplante Einnahmen", formatEur(totals.income.plan)],
      ["Geplante Ausgaben", formatEur(totals.expense.plan)],
      ["Geplantes Ergebnis", formatEur(totals.result.plan)],
      ...(withActual ? ([["Ergebnis bisher", formatEur(totals.result.actual)]] as [string, string][]) : []),
    ],
    sections: [section("EINNAHME", "Einnahmen", totals.income), section("AUSGABE", "Ausgaben", totals.expense)],
    brand: await clubPdfBrand(user.club),
  });
  return new Response(Buffer.from(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="budget-${year}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
