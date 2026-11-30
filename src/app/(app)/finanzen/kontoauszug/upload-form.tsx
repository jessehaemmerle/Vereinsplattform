"use client";

import { ActionForm, Input, SubmitButton } from "@/components/ui/form";
import type { FormState } from "@/lib/form";

export function UploadForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  return (
    <ActionForm action={action}>
      <Input
        label="Kontoauszug"
        name="file"
        type="file"
        accept=".xml,.csv,.txt,text/csv,application/xml,text/xml"
        required
        hint="camt.053 (XML) oder CSV, höchstens 2 MB"
      />
      <SubmitButton pendingText="Wird gelesen …">Hochladen und zuordnen</SubmitButton>
    </ActionForm>
  );
}
