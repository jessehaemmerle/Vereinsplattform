export type BudgetType = "EINNAHME" | "AUSGABE";
export type BudgetRow = { type: BudgetType; category: string; plan: number; actual: number; diff: number; share: number | null };

const cents = (v: unknown) => Math.round(Number(v) * 100);

/**
 * Plan against actual per category (in euros). diff is "better (+) or worse (−) than planned":
 * more income or less expense than planned is positive. share is actual / plan (null without a plan).
 */
export function compareBudget(
  lines: { type: BudgetType; category: string; amount: unknown }[],
  transactions: { type: BudgetType; category: string; amount: unknown }[],
): BudgetRow[] {
  const rows = new Map<string, { type: BudgetType; category: string; plan: number; actual: number }>();
  const row = (type: BudgetType, category: string) => {
    const key = `${type}:${category}`;
    if (!rows.has(key)) rows.set(key, { type, category, plan: 0, actual: 0 });
    return rows.get(key)!;
  };
  for (const l of lines) row(l.type, l.category).plan += cents(l.amount);
  for (const t of transactions) row(t.type, t.category).actual += cents(t.amount);
  return [...rows.values()]
    .map((r) => ({
      type: r.type,
      category: r.category,
      plan: r.plan / 100,
      actual: r.actual / 100,
      diff: (r.type === "EINNAHME" ? r.actual - r.plan : r.plan - r.actual) / 100,
      share: r.plan ? r.actual / r.plan : null,
    }))
    .sort((a, b) =>
      a.type === b.type ? b.plan - a.plan || b.actual - a.actual || a.category.localeCompare(b.category, "de") : a.type === "EINNAHME" ? -1 : 1,
    );
}

export function budgetTotals(rows: BudgetRow[]) {
  const sum = (type: BudgetType, key: "plan" | "actual") => rows.filter((r) => r.type === type).reduce((s, r) => s + cents(r[key]), 0) / 100;
  const income = { plan: sum("EINNAHME", "plan"), actual: sum("EINNAHME", "actual") };
  const expense = { plan: sum("AUSGABE", "plan"), actual: sum("AUSGABE", "actual") };
  return {
    income,
    expense,
    result: { plan: Math.round((income.plan - expense.plan) * 100) / 100, actual: Math.round((income.actual - expense.actual) * 100) / 100 },
  };
}

/** Share of the year that has passed (1 for past years, 0 for future ones) – what "on track" means mid-year. */
export function yearElapsed(year: number, today: Date) {
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  return Math.min(1, Math.max(0, (today.getTime() - start) / (end - start)));
}
