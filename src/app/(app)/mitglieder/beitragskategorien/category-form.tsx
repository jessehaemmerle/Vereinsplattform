"use client";

import { ActionForm, Checkbox, Input, SubmitButton } from "@/components/ui/form";
import type { FormState } from "@/lib/form";

export function CategoryForm({ action, category }: { action: (s: FormState, f: FormData) => Promise<FormState>; category?: { name: string; amount: string } }) {
  return (
    <ActionForm action={action} resetOnOk={!category} className="space-y-3">
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_10rem_auto]">
        <Input label="Name" name="name" defaultValue={category?.name} required placeholder="z. B. Erwachsene" />
        <Input label="Jahresbeitrag (EUR)" name="amount" inputMode="decimal" defaultValue={category?.amount ?? ""} required />
        <SubmitButton variant={category ? "secondary" : "primary"}>{category ? "Speichern" : "Anlegen"}</SubmitButton>
      </div>
      {!category && (
        <Checkbox
          name="assignSame"
          label="Mitglieder, die genau diesen Betrag zahlen, gleich zuordnen"
          hint="Praktisch beim ersten Einrichten. Mitglieder mit einer anderen Kategorie bleiben unverändert."
          defaultChecked
        />
      )}
    </ActionForm>
  );
}
