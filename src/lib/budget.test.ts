import { describe, expect, it } from "vitest";
import { budgetTotals, compareBudget, yearElapsed } from "./budget";

describe("compareBudget", () => {
  const lines = [
    { type: "EINNAHME" as const, category: "Mitgliedsbeitrag", amount: "4000" },
    { type: "AUSGABE" as const, category: "Miete", amount: 1200 },
    { type: "AUSGABE" as const, category: "Material", amount: "300.50" },
  ];
  const txs = [
    { type: "EINNAHME" as const, category: "Mitgliedsbeitrag", amount: "3800" },
    { type: "EINNAHME" as const, category: "Spende", amount: 150 },
    { type: "AUSGABE" as const, category: "Miete", amount: "600" },
    { type: "AUSGABE" as const, category: "Miete", amount: "700" },
  ];
  const rows = compareBudget(lines, txs);

  it("puts plan and actual of a category side by side, also unplanned ones", () => {
    expect(rows.find((r) => r.category === "Spende")).toMatchObject({ plan: 0, actual: 150, diff: 150, share: null });
    expect(rows.find((r) => r.category === "Material")).toMatchObject({ plan: 300.5, actual: 0, diff: 300.5, share: 0 });
  });

  it("counts less income and more expense than planned as negative", () => {
    expect(rows.find((r) => r.category === "Mitgliedsbeitrag")?.diff).toBe(-200);
    expect(rows.find((r) => r.category === "Miete")).toMatchObject({ actual: 1300, diff: -100 });
  });

  it("lists income first", () => {
    expect(rows.map((r) => r.type)).toEqual(["EINNAHME", "EINNAHME", "AUSGABE", "AUSGABE"]);
  });

  it("adds up to the planned and actual result without float drift", () => {
    expect(budgetTotals(rows)).toEqual({
      income: { plan: 4000, actual: 3950 },
      expense: { plan: 1500.5, actual: 1300 },
      result: { plan: 2499.5, actual: 2650 },
    });
  });
});

describe("yearElapsed", () => {
  it("is 0 before, 1 after and about half in the middle of the year", () => {
    expect(yearElapsed(2026, new Date("2025-12-31T00:00:00Z"))).toBe(0);
    expect(yearElapsed(2025, new Date("2026-06-01T00:00:00Z"))).toBe(1);
    expect(yearElapsed(2026, new Date("2026-07-02T12:00:00Z"))).toBeCloseTo(0.5, 2);
  });
});
