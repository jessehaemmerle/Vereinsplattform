"use client";

import { useState } from "react";
import type { Member } from "@prisma/client";
import { ActionForm, Checkbox, FormGrid, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { LinkButton } from "@/components/ui/button";
import { toDateInput } from "@/lib/format";
import type { FormState } from "@/lib/form";
import { STATUS_LABELS } from "./schema";

type MemberData = Omit<Member, "fee"> & { fee: string };

export function MemberForm({
  action,
  member,
  cancelHref,
  categories = [],
  groups = [],
  memberGroups = [],
  birthdayMailsOn = false,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  member?: MemberData;
  cancelHref: string;
  categories?: { id: string; name: string; amount: string }[];
  /** offered when the club uses groups */
  groups?: { id: string; name: string }[];
  memberGroups?: string[];
  /** whether the club has switched its birthday greetings on (they need both) */
  birthdayMailsOn?: boolean;
}) {
  const [categoryId, setCategoryId] = useState(member?.feeCategoryId ?? "");
  const category = categories.find((c) => c.id === categoryId);
  return (
    <ActionForm action={action} className="max-w-3xl">
      <fieldset className="space-y-5">
        <legend className="mb-3 font-semibold">Person</legend>
        <FormGrid>
          <Input label="Vorname" name="firstName" defaultValue={member?.firstName} required autoComplete="off" />
          <Input label="Nachname" name="lastName" defaultValue={member?.lastName} required autoComplete="off" />
          <Input label="E-Mail" name="email" type="email" defaultValue={member?.email} required autoComplete="off" />
          <Input label="Telefon" name="phone" defaultValue={member?.phone ?? ""} />
          <Input label="Geburtstag" name="birthday" type="date" defaultValue={toDateInput(member?.birthday)} />
        </FormGrid>
        {/* the hint is part of the label: it must not contain the name of another field ("E-Mail") */}
        <Checkbox
          name="birthdayMail"
          label="Geburtstagsmail versenden"
          hint={
            birthdayMailsOn
              ? "Das Mitglied bekommt an seinem Geburtstag automatisch den Gruß des Vereins. Dafür muss das Geburtsdatum eingetragen sein."
              : "Das Mitglied bekommt an seinem Geburtstag den Gruß des Vereins – sobald die Geburtstagsgrüße unter Einstellungen → Verein eingeschaltet sind. Dafür muss das Geburtsdatum eingetragen sein."
          }
          defaultChecked={member?.birthdayMail ?? false}
        />
      </fieldset>
      <fieldset className="border-line space-y-5 border-t pt-5">
        <legend className="mb-3 font-semibold">Adresse</legend>
        <Input label="Straße und Hausnummer" name="street" defaultValue={member?.street ?? ""} />
        <div className="grid grid-cols-[8rem_1fr] gap-5">
          <Input label="PLZ" name="zip" defaultValue={member?.zip ?? ""} />
          <Input label="Ort" name="city" defaultValue={member?.city ?? ""} />
        </div>
      </fieldset>
      <fieldset className="border-line space-y-5 border-t pt-5">
        <legend className="mb-3 font-semibold">Mitgliedschaft</legend>
        <FormGrid>
          <Select
            label="Status"
            name="status"
            defaultValue={member?.status ?? "AKTIV"}
            options={Object.entries(STATUS_LABELS).map(([value, label]) => ({ value, label }))}
          />
          <Input label="Funktion" name="function" defaultValue={member?.function ?? ""} placeholder="z. B. Obfrau, Kassier, Trainer" />
          <Input label="Eintrittsdatum" name="joinedAt" type="date" defaultValue={toDateInput(member?.joinedAt)} />
          <Input label="Austrittsdatum" name="leftAt" type="date" defaultValue={toDateInput(member?.leftAt)} />
          {categories.length > 0 && (
            <Select
              label="Beitragskategorie"
              name="feeCategoryId"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              options={[
                { value: "", label: "Individueller Beitrag" },
                ...categories.map((c) => ({ value: c.id, label: `${c.name} (€ ${c.amount.replace(".", ",")})` })),
              ]}
            />
          )}
          {category ? (
            <Input key="cat" label="Jahresbeitrag (EUR)" name="fee" value={category.amount} readOnly hint="Kommt aus der Kategorie" />
          ) : (
            <Input
              key="own"
              label="Jahresbeitrag (EUR)"
              name="fee"
              inputMode="decimal"
              defaultValue={member?.fee ?? "0"}
              hint="0 für beitragsfreie Mitglieder"
            />
          )}
        </FormGrid>
        {groups.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Gruppen</legend>
            <input type="hidden" name="groupsShown" value="1" />
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {groups.map((g) => (
                <label key={g.id} className="flex items-center gap-2 text-[15px]">
                  <input type="checkbox" name="groups" value={g.id} defaultChecked={memberGroups.includes(g.id)} className="size-4 accent-[var(--loden)]" />
                  {g.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Textarea label="Interne Notiz" name="notes" defaultValue={member?.notes ?? ""} rows={3} hint="Nur für den Vorstand sichtbar" />
      </fieldset>
      <fieldset className="border-line space-y-5 border-t pt-5">
        <legend className="mb-1 font-semibold">SEPA-Lastschrift (optional)</legend>
        <p className="text-muted text-sm">
          Mit unterschriebenem Mandat zieht der Verein den Beitrag ein. Ohne IBAN gibt es kein Mandat.
          {member?.sepaMandateRef && ` Mandatsreferenz: ${member.sepaMandateRef}${member.sepaMandateOnline ? " (online erteilt)" : ""}.`}
        </p>
        <FormGrid>
          <Input label="IBAN" name="sepaIban" defaultValue={member?.sepaIban ?? ""} autoComplete="off" />
          <Input label="BIC (optional)" name="sepaBic" defaultValue={member?.sepaBic ?? ""} autoComplete="off" />
          <Input label="Kontoinhaber (falls nicht das Mitglied)" name="sepaHolder" defaultValue={member?.sepaHolder ?? ""} />
          <Input
            label="Mandat unterschrieben am"
            name="sepaMandateDate"
            type="date"
            defaultValue={toDateInput(member?.sepaMandateDate)}
            hint="Leer lassen = heute"
          />
        </FormGrid>
      </fieldset>
      <div className="border-line flex gap-3 border-t pt-5">
        <SubmitButton>{member ? "Änderungen speichern" : "Mitglied anlegen"}</SubmitButton>
        <LinkButton href={cancelHref} variant="ghost">
          Abbrechen
        </LinkButton>
      </div>
    </ActionForm>
  );
}
