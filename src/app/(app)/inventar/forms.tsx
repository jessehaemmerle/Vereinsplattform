"use client";

import { ActionForm, FormGrid, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { LinkButton } from "@/components/ui/button";
import type { FormState } from "@/lib/form";

type Action = (s: FormState, f: FormData) => Promise<FormState>;
type ItemData = {
  name: string;
  category: string | null;
  identifier: string | null;
  condition: string | null;
  value: string;
  location: string | null;
  notes: string | null;
};

export function ItemForm({ action, item, categories, cancelHref }: { action: Action; item?: ItemData; categories: string[]; cancelHref: string }) {
  return (
    <ActionForm action={action} className="max-w-2xl">
      <FormGrid>
        <Input label="Bezeichnung" name="name" defaultValue={item?.name} required placeholder="z. B. Tenorhorn, Tracht Gr. 50, Schlüssel Proberaum" />
        <Input label="Kategorie" name="category" defaultValue={item?.category ?? ""} list="inventory-categories" placeholder="z. B. Instrumente" />
        <Input label="Inventar- oder Seriennummer" name="identifier" defaultValue={item?.identifier ?? ""} />
        <Input label="Zustand" name="condition" defaultValue={item?.condition ?? ""} placeholder="z. B. gut, Delle am Schallbecher" />
        <Input label="Wert (EUR, optional)" name="value" inputMode="decimal" defaultValue={item?.value ?? ""} />
        <Input label="Lagerort" name="location" defaultValue={item?.location ?? ""} placeholder="z. B. Proberaum, Schrank 2" />
      </FormGrid>
      <datalist id="inventory-categories">
        {categories.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <Textarea label="Notiz" name="notes" defaultValue={item?.notes ?? ""} rows={3} />
      <div className="flex gap-3">
        <SubmitButton>{item ? "Speichern" : "Anlegen"}</SubmitButton>
        <LinkButton href={cancelHref} variant="ghost">
          Abbrechen
        </LinkButton>
      </div>
    </ActionForm>
  );
}

export function LendForm({ action, members, today }: { action: Action; members: { id: string; name: string }[]; today: string }) {
  return (
    <ActionForm action={action} resetOnOk>
      <Select
        label="An Mitglied"
        name="memberId"
        options={[{ value: "", label: "– bitte wählen –" }, ...members.map((m) => ({ value: m.id, label: m.name }))]}
      />
      <Input label="Oder an jemand anderen" name="borrowerName" placeholder="Name, falls kein Mitglied" />
      <FormGrid>
        <Input label="Ausgegeben am" name="lentAt" type="date" defaultValue={today} required />
        <Input label="Rückgabe bis (optional)" name="dueAt" type="date" />
      </FormGrid>
      <Input label="Notiz" name="notes" placeholder="z. B. mit Koffer und Mundstück" />
      <SubmitButton>Verleihen</SubmitButton>
    </ActionForm>
  );
}
