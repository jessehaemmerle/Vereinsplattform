"use client";

import { ActionForm, Checkbox, Input, SubmitButton } from "@/components/ui/form";
import type { FormState } from "@/lib/form";

/** Online SEPA mandate in the member area, with the standard mandate text. */
export function MandateForm({
  action,
  club,
  defaultHolder,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  club: { name: string; creditorId: string };
  defaultHolder: string;
}) {
  return (
    <ActionForm action={action}>
      <Input label="IBAN" name="sepaIban" required autoComplete="off" />
      <Input label="Kontoinhaber" name="sepaHolder" defaultValue={defaultHolder} />
      <p className="text-muted text-sm">
        Ich ermächtige den {club.name} (Gläubiger-ID {club.creditorId}), Zahlungen von meinem Konto mittels SEPA-Lastschrift einzuziehen. Zugleich weise ich
        mein Kreditinstitut an, die vom {club.name} auf mein Konto gezogenen SEPA-Lastschriften einzulösen. Ich kann innerhalb von acht Wochen, beginnend mit
        dem Belastungsdatum, die Erstattung des belasteten Betrages verlangen. Es gelten dabei die mit meinem Kreditinstitut vereinbarten Bedingungen.
      </p>
      <Checkbox name="consent" label="Ich erteile dieses SEPA-Lastschrift-Mandat" />
      <SubmitButton>Mandat erteilen</SubmitButton>
    </ActionForm>
  );
}
