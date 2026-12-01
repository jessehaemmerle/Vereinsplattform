"use client";

import { ActionForm, Input, SubmitButton } from "@/components/ui/form";
import type { FormState } from "@/lib/form";

export function GroupForm({
  action,
  group,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  group?: { name: string; description: string | null };
}) {
  return (
    <ActionForm action={action}>
      <Input label="Name" name="name" defaultValue={group?.name} required placeholder="z. B. Jugend, Kampfmannschaft, Flügelhorn" />
      <Input label="Beschreibung (optional)" name="description" defaultValue={group?.description ?? ""} />
      <SubmitButton>{group ? "Speichern" : "Gruppe anlegen"}</SubmitButton>
    </ActionForm>
  );
}
