import Link from "next/link";
import { Download } from "lucide-react";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { yearRange } from "@/lib/format";
import { budgetTotals, compareBudget, yearElapsed } from "@/lib/budget";
import { DEFAULT_CATEGORIES } from "@/lib/finance";
import { formatEur, viennaYear } from "@/lib/format";
import { cn } from "@/lib/cn";
import { buttonClass } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/confirm-form";
import { EmptyState, PageHeader, Panel, Table, Td } from "@/components/ui/misc";
import { BudgetForm } from "./budget-form";
import { copyBudget, saveBudget } from "./actions";

export const metadata = { title: "Budget" };

const money = (n: number) => n.toFixed(2).replace(".", ",").replace(/,00$/, "");

export default async function BudgetPage({ searchParams }: { searchParams: Promise<{ jahr?: string; bearbeiten?: string }> }) {
  const user = await staff("finance:read", "FINANZEN");
  const sp = await searchParams;
  const thisYear = viennaYear();
  const requested = Number(sp.jahr);
  const year = Number.isInteger(requested) && requested > 1990 && requested < 2200 ? requested : thisYear;
  const [lines, txs, lastTxs, usedCategories] = await Promise.all([
    db.budgetLine.findMany({ where: { clubId: user.clubId, year } }),
    db.transaction.findMany({ where: { clubId: user.clubId, date: yearRange(year) }, select: { type: true, category: true, amount: true } }),
    db.transaction.groupBy({ by: ["type", "category"], where: { clubId: user.clubId, date: yearRange(year - 1) }, _sum: { amount: true } }),
    db.transaction.findMany({ where: { clubId: user.clubId }, distinct: ["type", "category"], select: { type: true, category: true } }),
  ]);
  const rows = compareBudget(lines, txs);
  const totals = budgetTotals(rows);
  const elapsed = yearElapsed(year, new Date());
  const canWrite = can(user.role, "finance:write");
  const editing = canWrite && (sp.bearbeiten === "1" || lines.length === 0);

  // every category that could be planned: defaults, used ones, planned ones
  const last = new Map(lastTxs.map((t) => [`${t.type}:${t.category}`, Number(t._sum.amount ?? 0)]));
  const planned = new Map(lines.map((l) => [`${l.type}:${l.category}`, Number(l.amount)]));
  const keys = new Set<string>([
    ...DEFAULT_CATEGORIES.EINNAHME.map((c) => `EINNAHME:${c}`),
    ...DEFAULT_CATEGORIES.AUSGABE.map((c) => `AUSGABE:${c}`),
    ...usedCategories.map((t) => `${t.type}:${t.category}`),
    ...planned.keys(),
  ]);
  const formLines = [...keys]
    .map((k) => {
      const [type, ...rest] = k.split(":");
      const category = rest.join(":");
      return {
        type: type as "EINNAHME" | "AUSGABE",
        category,
        amount: planned.has(k) ? money(planned.get(k)!) : "",
        actual: last.has(k) ? money(last.get(k)!) : "",
      };
    })
    .sort(
      (a, b) => (planned.get(`${b.type}:${b.category}`) ?? -1) - (planned.get(`${a.type}:${a.category}`) ?? -1) || a.category.localeCompare(b.category, "de"),
    );

  const section = (type: "EINNAHME" | "AUSGABE", title: string) => {
    const list = rows.filter((r) => r.type === type);
    const total = type === "EINNAHME" ? totals.income : totals.expense;
    return (
      <Panel title={title}>
        {list.length === 0 ? (
          <p className="text-muted text-sm">Nichts geplant und nichts gebucht.</p>
        ) : (
          <Table
            head={[
              "Kategorie",
              <span key="p" className="block text-right">
                Plan
              </span>,
              <span key="i" className="block text-right">
                Ist
              </span>,
              <span key="a" className="block text-right">
                Abweichung
              </span>,
            ]}
          >
            {list.map((r) => {
              const pct = r.share === null ? null : Math.round(r.share * 100);
              // expenses running ahead of the year (or income lagging behind at year end) need attention
              const warn = type === "AUSGABE" ? r.share !== null && r.share > Math.max(elapsed, 0.25) + 0.1 : elapsed >= 1 && r.diff < 0;
              return (
                <tr key={r.category} data-testid="budget-row">
                  <Td>
                    {r.category}
                    {r.plan > 0 && (
                      <div className="bg-line/60 mt-1.5 h-1.5 w-full max-w-48 overflow-hidden rounded-full" aria-hidden>
                        <div className={cn("h-full", warn ? "bg-danger" : "bg-loden")} style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
                      </div>
                    )}
                  </Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">{r.plan ? formatEur(r.plan) : "–"}</Td>
                  <Td className="text-right whitespace-nowrap tabular-nums">
                    {formatEur(r.actual)}
                    {pct !== null && <span className="text-muted block text-xs">{pct} %</span>}
                  </Td>
                  <Td className={cn("text-right whitespace-nowrap tabular-nums", r.diff < 0 ? "text-danger" : r.diff > 0 ? "text-ok" : "text-muted")}>
                    {r.diff > 0 ? "+" : r.diff < 0 ? "−" : ""}
                    {formatEur(Math.abs(r.diff))}
                  </Td>
                </tr>
              );
            })}
            <tr className="font-semibold">
              <Td>Summe</Td>
              <Td className="text-right tabular-nums">{formatEur(total.plan)}</Td>
              <Td className="text-right tabular-nums">{formatEur(total.actual)}</Td>
              <Td />
            </tr>
          </Table>
        )}
      </Panel>
    );
  };

  return (
    <>
      <PageHeader
        title={`Budget ${year}`}
        description={
          year === thisYear
            ? `Plan und Ist im Vergleich. ${Math.round(elapsed * 100)} % des Jahres sind vorbei.`
            : year < thisYear
              ? "Plan und Ergebnis des abgeschlossenen Jahres."
              : "Vorschau für die Generalversammlung."
        }
        actions={
          <>
            {[year - 1, year + 1].map((y) => (
              <Link key={y} href={`/finanzen/budget?jahr=${y}`} className={buttonClass("ghost")}>
                {y}
              </Link>
            ))}
            {lines.length > 0 && (
              <a href={`/api/finanzen/budget?jahr=${year}`} className={buttonClass("secondary")}>
                <Download className="size-4" /> PDF
              </a>
            )}
            {canWrite && !editing && (
              <Link href={`/finanzen/budget?jahr=${year}&bearbeiten=1`} className={buttonClass("primary")}>
                Budget bearbeiten
              </Link>
            )}
          </>
        }
      />
      {editing ? (
        <div className="space-y-6">
          {lines.length === 0 && (
            <EmptyState title={`Noch kein Budget für ${year}`}>
              Trage unten die geplanten Beträge ein oder übernimm sie aus dem Vorjahr.
              <span className="mt-4 flex flex-wrap justify-center gap-2">
                <ActionButton action={copyBudget} fields={{ year: String(year), from: "plan" }}>
                  Budget {year - 1} übernehmen
                </ActionButton>
                <ActionButton action={copyBudget} fields={{ year: String(year), from: "ist" }}>
                  Ergebnis {year - 1} als Plan übernehmen
                </ActionButton>
              </span>
            </EmptyState>
          )}
          <Panel title="Plan bearbeiten">
            <BudgetForm action={saveBudget.bind(null, year)} lines={formLines} />
          </Panel>
          {lines.length > 0 && (
            <Link href={`/finanzen/budget?jahr=${year}`} className="text-muted text-sm hover:underline">
              Zurück zum Vergleich
            </Link>
          )}
        </div>
      ) : lines.length === 0 ? (
        <EmptyState title={`Noch kein Budget für ${year}`}>Das Budget legt der Kassier an.</EmptyState>
      ) : (
        <>
          <div className="border-line bg-surface mb-6 grid grid-cols-1 overflow-hidden rounded-lg border sm:grid-cols-3">
            {[
              ["Einnahmen", totals.income],
              ["Ausgaben", totals.expense],
              ["Ergebnis", totals.result],
            ].map(([label, t], i) => {
              const v = t as { plan: number; actual: number };
              return (
                <div key={label as string} className={cn("border-line p-5", i > 0 && "border-t sm:border-t-0 sm:border-l")}>
                  <p className="text-muted text-sm">{label as string}</p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{formatEur(v.actual)}</p>
                  <p className="text-muted text-sm">geplant {formatEur(v.plan)}</p>
                </div>
              );
            })}
          </div>
          <div className="space-y-6">
            {section("EINNAHME", "Einnahmen")}
            {section("AUSGABE", "Ausgaben")}
          </div>
        </>
      )}
    </>
  );
}
