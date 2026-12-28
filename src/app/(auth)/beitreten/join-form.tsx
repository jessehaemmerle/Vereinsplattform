"use client";

import { useState } from "react";
import { ActionForm, Checkbox, FormGrid, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { submitApplication } from "./actions";

export function JoinForm({
  token,
  club,
  categories,
}: {
  token: string;
  club: { name: string; creditorId: string | null; sepa: boolean };
  categories: { id: string; label: string }[];
}) {
  const [sepa, setSepa] = useState(false);
  return (
    <ActionForm action={submitApplication} resetOnOk>
      <input type="hidden" name="t" value={token} />
      {/* honeypot: invisible for people, irresistible for bots */}
      <div aria-hidden className="absolute -left-[9999px]">
        <label>
          Website
          <input name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <FormGrid>
        <Input label="Vorname" name="firstName" required autoComplete="given-name" />
        <Input label="Nachname" name="lastName" required autoComplete="family-name" />
        <Input label="E-Mail" name="email" type="email" required autoComplete="email" />
        <Input label="Telefon" name="phone" type="tel" required autoComplete="tel" />
        <Input label="Geburtsdatum (optional)" name="birthday" type="date" autoComplete="bday" />
      </FormGrid>
      <Input label="Straße und Hausnummer" name="street" required autoComplete="street-address" />
      <div className="grid grid-cols-[7rem_1fr] gap-5">
        <Input label="PLZ" name="zip" required autoComplete="postal-code" />
        <Input label="Ort" name="city" required autoComplete="address-level2" />
      </div>
      {categories.length > 0 && (
        <Select
          label="Mitgliedschaft"
          name="feeCategoryId"
          options={[{ value: "", label: "Bitte wählen oder offen lassen" }, ...categories.map((c) => ({ value: c.id, label: c.label }))]}
        />
      )}
      <Textarea label="Nachricht an den Vorstand (optional)" name="message" rows={3} />
      {club.sepa && (
        <fieldset className="border-line space-y-4 rounded-md border p-4">
          <legend className="px-1 text-sm font-medium">Beitrag per Lastschrift (optional)</legend>
          <Input label="IBAN" name="sepaIban" autoComplete="off" onChange={(e) => setSepa(e.target.value.trim().length > 0)} />
          {sepa && (
            <>
              <Input label="Kontoinhaber (falls nicht du selbst)" name="sepaHolder" />
              <p className="text-muted text-sm">
                Ich ermächtige den {club.name} (Gläubiger-ID {club.creditorId}), Zahlungen von meinem Konto mittels SEPA-Lastschrift einzuziehen. Zugleich weise
                ich mein Kreditinstitut an, die vom {club.name} auf mein Konto gezogenen SEPA-Lastschriften einzulösen. Ich kann innerhalb von acht Wochen,
                beginnend mit dem Belastungsdatum, die Erstattung des belasteten Betrages verlangen. Es gelten dabei die mit meinem Kreditinstitut vereinbarten
                Bedingungen. Das Mandat gilt ab der Aufnahme in den Verein.
              </p>
              <Checkbox name="sepaConsent" label="Ich erteile dieses SEPA-Lastschrift-Mandat" />
            </>
          )}
        </fieldset>
      )}
      <Checkbox
        name="consent"
        label={`Ich bin einverstanden, dass der ${club.name} meine Angaben zur Bearbeitung des Antrags und, nach der Aufnahme, zur Mitgliederverwaltung verwendet.`}
      />
      <SubmitButton className="w-full" pendingText="Wird gesendet …">
        Antrag senden
      </SubmitButton>
    </ActionForm>
  );
}
