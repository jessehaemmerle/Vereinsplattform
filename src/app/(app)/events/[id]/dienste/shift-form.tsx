"use client";

import { ActionForm, FormGrid, Input, SubmitButton } from "@/components/ui/form";
import type { FormState } from "@/lib/form";

export function ShiftForm({ action, defaultStart }: { action: (s: FormState, f: FormData) => Promise<FormState>; defaultStart: string }) {
  return (
    <ActionForm action={action} resetOnOk>
      <Input label="Dienst" name="title" required placeholder="z. B. Ausschank, Kassa, Aufbau" />
      <FormGrid>
        <Input label="Beginn" name="startsAt" type="datetime-local" defaultValue={defaultStart} required />
        <Input label="Ende (optional)" name="endsAt" type="datetime-local" />
      </FormGrid>
      <Input label="Anzahl Personen" name="slots" type="number" min={1} max={200} defaultValue={2} required />
      <Input label="Hinweis (optional)" name="notes" placeholder="z. B. Treffpunkt beim Zelt" />
      <SubmitButton>Dienst anlegen</SubmitButton>
    </ActionForm>
  );
}
