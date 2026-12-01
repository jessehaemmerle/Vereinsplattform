"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/form";

type Line = { type: "EINNAHME" | "AUSGABE"; category: string; amount: string; actual: string; fixed?: boolean };

/** Editable plan: one amount per category, new categories can be added. */
export function BudgetForm({ action, lines }: { action: (s: FormState, f: FormData) => Promise<FormState>; lines: Line[] }) {
  const [rows, setRows] = useState<Line[]>(lines.map((l) => ({ ...l, fixed: true })));
  const add = (type: Line["type"]) => setRows((r) => [...r, { type, category: "", amount: "", actual: "" }]);
  const section = (type: Line["type"], title: string) => (
    <fieldset className="space-y-2">
      <legend className="mb-2 font-semibold">{title}</legend>
      <div className="text-muted grid grid-cols-[1fr_8rem] gap-3 text-xs sm:grid-cols-[1fr_8rem_8rem]">
        <span>Kategorie</span>
        <span className="text-right">Plan (EUR)</span>
        <span className="hidden text-right sm:block">Vorjahr Ist</span>
      </div>
      {rows.map((row, i) =>
        row.type !== type ? null : (
          <div key={i} className="grid grid-cols-[1fr_8rem] items-center gap-3 sm:grid-cols-[1fr_8rem_8rem]">
            <input type="hidden" name={`type_${i}`} value={row.type} />
            {row.fixed ? (
              <>
                <input type="hidden" name={`category_${i}`} value={row.category} />
                <span>{row.category}</span>
              </>
            ) : (
              <input
                name={`category_${i}`}
                aria-label="Neue Kategorie"
                placeholder="Neue Kategorie"
                defaultValue={row.category}
                className="border-line bg-surface h-9 rounded-md border px-3"
              />
            )}
            <input
              name={`amount_${i}`}
              inputMode="decimal"
              aria-label={`Plan ${row.category || "neue Kategorie"}`}
              defaultValue={row.amount}
              placeholder="0"
              className="border-line bg-surface h-9 rounded-md border px-3 text-right tabular-nums"
            />
            <span className="text-muted hidden text-right text-sm tabular-nums sm:block">{row.actual}</span>
          </div>
        ),
      )}
      <Button type="button" variant="ghost" size="sm" onClick={() => add(type)}>
        <Plus className="size-4" /> Kategorie
      </Button>
    </fieldset>
  );
  return (
    <ActionForm action={action}>
      <div className="grid gap-8 lg:grid-cols-2">
        {section("EINNAHME", "Geplante Einnahmen")}
        {section("AUSGABE", "Geplante Ausgaben")}
      </div>
      <SubmitButton>Budget speichern</SubmitButton>
    </ActionForm>
  );
}
