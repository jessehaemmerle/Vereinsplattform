"use client";

import { ActionForm, FormGrid, Input, SubmitButton } from "@/components/ui/form";
import type { FormState } from "@/lib/form";

export function HonorForm({ action, today }: { action: (s: FormState, f: FormData) => Promise<FormState>; today: string }) {
  return (
    <ActionForm action={action} resetOnOk>
      <FormGrid>
        <Input label="Ehrung" name="title" required placeholder="z. B. Ehrennadel in Silber" />
        <Input label="Verliehen am" name="awardedOn" type="date" defaultValue={today} required />
      </FormGrid>
      <Input label="Anmerkung (optional)" name="note" placeholder="z. B. bei der Generalversammlung" />
      <SubmitButton variant="secondary">Ehrung eintragen</SubmitButton>
    </ActionForm>
  );
}
