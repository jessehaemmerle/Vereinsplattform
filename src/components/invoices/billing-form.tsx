"use client";

import { ActionForm, FormGrid, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { TAX_MODE_LABELS } from "@/lib/invoice-calc";
import type { FormState } from "@/lib/form";

type Values = {
  taxMode: string;
  invoicePrefix: string;
  paymentTermsDays: number;
  iban: string | null;
  bic: string | null;
  bankName: string | null;
  invoiceFooter: string | null;
  vatId?: string | null;
  reminderAfterDays: number | null;
  reminderMax: number;
  creditorId?: string | null;
};

export function BillingForm({
  action,
  values,
  withVatId,
  vatIdHint,
  withCreditorId,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  values: Values;
  withVatId?: boolean;
  vatIdHint?: string;
  withCreditorId?: boolean;
}) {
  return (
    <ActionForm action={action} className="max-w-3xl">
      <Select
        label="Umsatzsteuer"
        name="taxMode"
        defaultValue={values.taxMode}
        options={Object.entries(TAX_MODE_LABELS).map(([value, label]) => ({ value, label }))}
        hint="Im Zweifel mit Steuerberatung abklären. Gemeinnützige Vereine sind mit vielen Einnahmen nicht steuerbar, mit wirtschaftlichen Tätigkeiten (z. B. Feste) aber unter Umständen schon."
      />
      <FormGrid>
        {withVatId && (
          <Input
            label="UID-Nummer"
            name="vatId"
            defaultValue={values.vatId ?? ""}
            placeholder="ATU12345678"
            hint="Pflicht bei umsatzsteuerpflichtigen Rechnungen"
          />
        )}
        <Input label="Nummernkreis-Präfix" name="invoicePrefix" defaultValue={values.invoicePrefix} hint="Ergibt z. B. RE-2026-0001" />
        <Input label="Zahlungsziel (Tage)" name="paymentTermsDays" type="number" min={0} max={120} defaultValue={values.paymentTermsDays} />
        <Input label="IBAN" name="iban" defaultValue={values.iban ?? ""} hint="Für Überweisung und QR-Code auf der Rechnung" />
        <Input label="BIC (optional)" name="bic" defaultValue={values.bic ?? ""} />
        <Input label="Bank" name="bankName" defaultValue={values.bankName ?? ""} />
        {withCreditorId && (
          <Input
            label="Gläubiger-ID (SEPA, optional)"
            name="creditorId"
            defaultValue={values.creditorId ?? ""}
            placeholder="AT12ZZZ00000000001"
            hint="Nur für Lastschriften nötig. Beantragen bei der Oesterreichischen Nationalbank."
          />
        )}
      </FormGrid>
      {!withVatId && vatIdHint && <p className="text-muted text-sm">{vatIdHint}</p>}
      <Textarea
        label="Fußzeile (optional)"
        name="invoiceFooter"
        rows={2}
        defaultValue={values.invoiceFooter ?? ""}
        placeholder="z. B. ZVR-Zahl, Bankverbindung, Kontaktperson"
      />
      <fieldset className="border-line space-y-3 border-t pt-5">
        <legend className="mb-1 font-semibold">Automatische Zahlungserinnerungen</legend>
        <p className="text-muted text-sm">
          Ist eine Rechnung überfällig, geht nach der gewählten Frist eine freundliche Erinnerung mit der Rechnung im Anhang an den Empfänger. Rechnungen ohne
          E-Mail-Adresse werden übersprungen.
        </p>
        <FormGrid>
          <Select
            label="Erinnern"
            name="reminderAfterDays"
            defaultValue={values.reminderAfterDays?.toString() ?? ""}
            options={[
              { value: "", label: "nicht automatisch" },
              ...[3, 7, 14, 21, 30].map((d) => ({ value: String(d), label: `${d} Tage nach Fälligkeit, dann im selben Abstand` })),
            ]}
          />
          <Input label="Höchstens (Erinnerungen je Rechnung)" name="reminderMax" type="number" min={1} max={5} defaultValue={values.reminderMax} />
        </FormGrid>
      </fieldset>
      <SubmitButton>Einstellungen speichern</SubmitButton>
    </ActionForm>
  );
}
