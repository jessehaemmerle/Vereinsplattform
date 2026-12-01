"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { guarded, writer } from "@/lib/guard";
import { handleError, type FormState } from "@/lib/form";
import { yearRange } from "@/lib/audit";
import { logActivity } from "@/lib/activity";
import { flash } from "@/lib/flash";

const parseAmount = (v: FormDataEntryValue | null) => {
  const text = String(v ?? "")
    .replace(/[\s€]/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "")
    .replace(",", ".");
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? Math.round(n * 100) / 100 : NaN;
};

const validYear = (y: number) => Number.isInteger(y) && y > 1990 && y < 2200;

/**
 * Saves the plan of a year from the budget table: rows i = 0..n with type_i, category_i, amount_i.
 * Empty amounts remove the line.
 */
export async function saveBudget(year: number, _: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await writer("finance:write", "FINANZEN");
    if (!validYear(year)) return { error: "Ungültiges Jahr." };
    const lines = new Map<string, { type: "EINNAHME" | "AUSGABE"; category: string; amount: number }>();
    const fieldErrors: Record<string, string> = {};
    for (let i = 0; i < 300 && formData.has(`type_${i}`); i++) {
      const type = formData.get(`type_${i}`);
      const category = String(formData.get(`category_${i}`) ?? "")
        .trim()
        .slice(0, 80);
      const amount = parseAmount(formData.get(`amount_${i}`));
      if ((type !== "EINNAHME" && type !== "AUSGABE") || !category || amount === null) continue;
      if (Number.isNaN(amount)) {
        fieldErrors[`amount_${i}`] = "Keine gültige Zahl";
        continue;
      }
      if (amount === 0) continue;
      const key = `${type}:${category.toLowerCase()}`;
      const prev = lines.get(key);
      lines.set(key, { type, category: prev?.category ?? category, amount: (prev?.amount ?? 0) + amount });
    }
    if (Object.keys(fieldErrors).length) return { error: "Bitte prüfe die markierten Beträge.", fieldErrors };
    await db.$transaction([
      db.budgetLine.deleteMany({ where: { clubId: user.clubId, year } }),
      db.budgetLine.createMany({ data: [...lines.values()].map((l) => ({ ...l, clubId: user.clubId, year })) }),
    ]);
    await logActivity({ clubId: user.clubId, userId: user.id, action: "budget_saved", detail: String(year) });
    revalidatePath("/finanzen/budget");
    return { ok: `Budget ${year} gespeichert.` };
  } catch (e) {
    return handleError(e);
  }
}

/** Starts a year's plan from last year's plan or from last year's actual figures (rounded to whole euros). */
export async function copyBudget(formData: FormData) {
  const year = Number(formData.get("year"));
  await guarded(async () => {
    const user = await writer("finance:write", "FINANZEN");
    if (!validYear(year)) return;
    const source = formData.get("from") === "ist" ? "ist" : "plan";
    let lines: { type: "EINNAHME" | "AUSGABE"; category: string; amount: number }[];
    if (source === "plan") {
      lines = (await db.budgetLine.findMany({ where: { clubId: user.clubId, year: year - 1 } })).map((l) => ({
        type: l.type,
        category: l.category,
        amount: Number(l.amount),
      }));
    } else {
      const sums = await db.transaction.groupBy({
        by: ["type", "category"],
        where: { clubId: user.clubId, date: yearRange(year - 1) },
        _sum: { amount: true },
      });
      lines = sums.map((s) => ({ type: s.type, category: s.category, amount: Math.round(Number(s._sum.amount ?? 0)) })).filter((l) => l.amount > 0);
    }
    if (!lines.length) {
      await flash(source === "plan" ? `Für ${year - 1} gibt es kein Budget.` : `${year - 1} hat keine Buchungen.`, "error");
      return;
    }
    await db.$transaction([
      db.budgetLine.deleteMany({ where: { clubId: user.clubId, year } }),
      db.budgetLine.createMany({ data: lines.map((l) => ({ ...l, clubId: user.clubId, year })) }),
    ]);
    await logActivity({
      clubId: user.clubId,
      userId: user.id,
      action: "budget_saved",
      detail: `${year} aus ${source === "plan" ? "Budget" : "Ergebnis"} ${year - 1}`,
    });
    await flash(`Budget ${year} aus ${source === "plan" ? "dem Budget" : "den Zahlen"} von ${year - 1} übernommen. Passe die Beträge jetzt an.`);
  });
  revalidatePath("/finanzen/budget");
}
