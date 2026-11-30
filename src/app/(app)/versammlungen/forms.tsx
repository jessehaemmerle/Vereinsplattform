"use client";

import { ActionForm, Checkbox, FormGrid, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { LinkButton } from "@/components/ui/button";
import type { FormState } from "@/lib/form";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

export function MeetingForm({
  action,
  meeting,
  canCalendar,
}: {
  action: Action;
  meeting: { title: string; startsAt: string; location: string; agenda: string; calendar: boolean };
  canCalendar: boolean;
}) {
  return (
    <ActionForm action={action} className="max-w-2xl">
      <Input label="Titel" name="title" defaultValue={meeting.title} required />
      <FormGrid>
        <Input label="Beginn" name="startsAt" type="datetime-local" defaultValue={meeting.startsAt} required />
        <Input label="Ort" name="location" defaultValue={meeting.location} placeholder="z. B. Gasthaus zur Post, Saal" />
      </FormGrid>
      <Textarea
        label="Tagesordnung"
        name="agenda"
        defaultValue={meeting.agenda}
        rows={10}
        hint="Ein Punkt pro Zeile. Die Nummerierung kommt automatisch."
        required
      />
      {canCalendar && <Checkbox name="calendar" label="Als Termin in den Kalender eintragen" defaultChecked={meeting.calendar} />}
      <div className="flex gap-3">
        <SubmitButton>Speichern</SubmitButton>
        <LinkButton href="/versammlungen" variant="ghost">
          Abbrechen
        </LinkButton>
      </div>
    </ActionForm>
  );
}

export function InvitationForm({ action, subject, body, late }: { action: Action; subject: string; body: string; late: boolean }) {
  return (
    <ActionForm action={action}>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">An</legend>
        <div className="flex flex-wrap gap-4">
          <Checkbox name="statuses" value="AKTIV" label="Aktive" defaultChecked />
          <Checkbox name="statuses" value="EHRENMITGLIED" label="Ehrenmitglieder" defaultChecked />
          <Checkbox name="statuses" value="PASSIV" label="Passive" defaultChecked />
        </div>
      </fieldset>
      <Input label="Betreff" name="subject" defaultValue={subject} required />
      <Textarea label="Einladung" name="body" defaultValue={body} rows={16} hint="{{vorname}} und {{nachname}} werden je Mitglied ersetzt." required />
      {late && <Checkbox name="late" label="Die Einladungsfrist ist knapp oder vorbei – trotzdem senden" />}
      <SubmitButton pendingText="Wird gesendet …">Einladung senden</SubmitButton>
    </ActionForm>
  );
}

export function MinutesForm({ action, minutes, template }: { action: Action; minutes: string; template: string }) {
  return (
    <ActionForm action={action}>
      <Textarea label="Protokoll" name="minutes" defaultValue={minutes || template} rows={18} />
      <SubmitButton>Protokoll speichern</SubmitButton>
    </ActionForm>
  );
}

export function ResolutionForm({ action }: { action: Action }) {
  return (
    <ActionForm action={action} resetOnOk>
      <Textarea label="Beschluss" name="text" rows={3} required placeholder="z. B. Der Mitgliedsbeitrag für Erwachsene wird ab 2027 auf € 45 festgesetzt." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Select
          label="Ergebnis"
          name="result"
          options={[
            { value: "ANGENOMMEN", label: "angenommen" },
            { value: "ABGELEHNT", label: "abgelehnt" },
            { value: "VERTAGT", label: "vertagt" },
          ]}
        />
        <Input label="Dafür" name="votesYes" inputMode="numeric" />
        <Input label="Dagegen" name="votesNo" inputMode="numeric" />
        <Input label="Enthaltungen" name="votesAbstain" inputMode="numeric" />
      </div>
      <SubmitButton variant="secondary">Beschluss festhalten</SubmitButton>
    </ActionForm>
  );
}

export function NoticeDaysForm({ action, days }: { action: Action; days: number }) {
  return (
    <ActionForm action={action} className="space-y-3">
      <div className="flex items-end gap-3">
        <Input label="Einladungsfrist laut Statuten (Tage)" name="meetingNoticeDays" type="number" min={0} max={120} defaultValue={days} className="w-56" />
        <SubmitButton variant="secondary">Speichern</SubmitButton>
      </div>
    </ActionForm>
  );
}
