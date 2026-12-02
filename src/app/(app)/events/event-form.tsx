"use client";

import { ActionForm, Checkbox, FormGrid, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { LinkButton } from "@/components/ui/button";
import type { FormState } from "@/lib/form";

type EventData = {
  title: string;
  description: string | null;
  location: string | null;
  startsAt: string;
  endsAt: string;
  cost: string;
  public: boolean;
  rsvp: boolean;
  groupId?: string | null;
};

export function EventForm({
  action,
  event,
  groups = [],
  canCost = true,
}: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  event?: EventData;
  groups?: { id: string; name: string }[];
  /** costs are booked in the cash book, so only roles that may write it see the field */
  canCost?: boolean;
}) {
  return (
    <ActionForm action={action} className="max-w-2xl">
      <Input label="Titel" name="title" defaultValue={event?.title} required placeholder="z. B. Jahreshauptversammlung" />
      <FormGrid>
        <Input label="Beginn" name="startsAt" type="datetime-local" defaultValue={event?.startsAt} required />
        <Input label="Ende (optional)" name="endsAt" type="datetime-local" defaultValue={event?.endsAt} />
      </FormGrid>
      <Input label="Ort" name="location" defaultValue={event?.location ?? ""} />
      {groups.length > 0 && (
        <Select
          label="Für wen"
          name="groupId"
          defaultValue={event?.groupId ?? ""}
          options={[{ value: "", label: "Ganzer Verein" }, ...groups.map((g) => ({ value: g.id, label: `Nur ${g.name}` }))]}
          hint="Gruppentermine sehen im Mitgliederbereich nur die Mitglieder der Gruppe."
        />
      )}
      <Textarea label="Beschreibung" name="description" defaultValue={event?.description ?? ""} rows={5} />
      {canCost && (
        <Input
          label="Kosten für den Verein (EUR, optional)"
          name="cost"
          inputMode="decimal"
          defaultValue={event?.cost}
          hint="Wird automatisch als Ausgabe „Eventkosten“ in den Finanzen gebucht und bei Änderungen angepasst."
        />
      )}
      <Checkbox
        label="Für Mitglieder sichtbar"
        name="public"
        defaultChecked={event?.public ?? true}
        hint="Erscheint im Mitgliederbereich und im Kalender-Abo."
      />
      <Checkbox
        label="Zu- und Absagen erfragen"
        name="rsvp"
        defaultChecked={event?.rsvp ?? false}
        hint="Mitglieder sagen im Mitgliederbereich zu oder ab. Du siehst, wer kommt, und erfasst danach die Anwesenheit."
      />
      <div className="flex gap-3">
        <SubmitButton>{event ? "Termin speichern" : "Termin anlegen"}</SubmitButton>
        <LinkButton href="/events" variant="ghost">
          Abbrechen
        </LinkButton>
      </div>
    </ActionForm>
  );
}
