"use client";

import { ActionForm, Checkbox, FormGrid, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { changePassword, inviteUser, updateClub, updateFeatures, updateMfaPolicy, updateProfile } from "./actions";
import { FEATURES } from "@/lib/features";
import Link from "next/link";
import { ROLE_DESCRIPTIONS, ROLE_LABELS, STAFF_ROLES } from "@/lib/permissions";

export function ClubForm({
  club,
  birthdayTicked,
  birthdayTemplateHref,
}: {
  club: {
    name: string;
    email: string | null;
    address: string | null;
    iban: string | null;
    bankName: string | null;
    openingBalance: string;
    birthdayMails: boolean;
  };
  /** members the board ticked "Geburtstagsmail versenden" for */
  birthdayTicked: number;
  /** where the greeting is edited, if the club has the messages module */
  birthdayTemplateHref: string | null;
}) {
  return (
    <ActionForm action={updateClub}>
      <FormGrid>
        <Input label="Vereinsname" name="name" defaultValue={club.name} required />
        <Input label="Kontakt-E-Mail" name="email" type="email" defaultValue={club.email ?? ""} hint="Antworten auf Rundschreiben gehen hierhin" />
      </FormGrid>
      <Textarea label="Anschrift" name="address" defaultValue={club.address ?? ""} rows={2} />
      <FormGrid>
        <Input label="IBAN" name="iban" defaultValue={club.iban ?? ""} />
        <Input label="Bank" name="bankName" defaultValue={club.bankName ?? ""} />
        <Input
          label="Anfangsbestand der Kassa (EUR)"
          name="openingBalance"
          inputMode="decimal"
          defaultValue={club.openingBalance}
          hint="Kassastand vor der ersten erfassten Buchung"
        />
      </FormGrid>
      <fieldset className="border-line space-y-4 rounded-md border p-4">
        <legend className="px-1 text-sm font-medium">Geburtstagsgrüße</legend>
        <Checkbox
          name="birthdayMails"
          label="Mitgliedern am Geburtstag automatisch per E-Mail gratulieren"
          hint="Die E-Mail geht am Morgen des Geburtstags im Namen des Vereins hinaus – an jene Mitglieder, bei denen „Geburtstagsmail versenden“ angehakt ist (Mitglied bearbeiten) und ein Geburtsdatum eingetragen ist."
          defaultChecked={club.birthdayMails}
        />
        <p className="text-muted text-sm" data-testid="birthday-ticked">
          {birthdayTicked === 0
            ? "Bei noch keinem Mitglied ist „Geburtstagsmail versenden“ angehakt."
            : birthdayTicked === 1
              ? "Bei 1 Mitglied ist „Geburtstagsmail versenden“ angehakt."
              : `Bei ${birthdayTicked} Mitgliedern ist „Geburtstagsmail versenden“ angehakt.`}{" "}
          {birthdayTemplateHref ? (
            <>
              Den Text bearbeitest du unter{" "}
              <Link href={birthdayTemplateHref} className="text-loden underline-offset-4 hover:underline">
                Nachrichten → Vorlagen → Geburtstagsgruß
              </Link>
              .
            </>
          ) : (
            "Es geht der Standardgruß hinaus."
          )}
        </p>
      </fieldset>
      <SubmitButton>Vereinsdaten speichern</SubmitButton>
    </ActionForm>
  );
}

export function InviteForm() {
  const roles = STAFF_ROLES.map((r) => ({ value: r, label: `${ROLE_LABELS[r]} – ${ROLE_DESCRIPTIONS[r]}` }));
  return (
    <ActionForm action={inviteUser} resetOnOk>
      <FormGrid>
        <Input label="Name" name="name" required />
        <Input label="E-Mail" name="email" type="email" required />
      </FormGrid>
      <Select label="Rolle" name="role" defaultValue="VORSTAND" options={roles} />
      <SubmitButton pendingText="Wird gesendet …">Einladung senden</SubmitButton>
    </ActionForm>
  );
}

export function ProfileForm({ name, emailNotifications }: { name: string; emailNotifications: boolean }) {
  return (
    <ActionForm action={updateProfile}>
      <Input label="Name" name="name" defaultValue={name} required />
      <Checkbox label="E-Mails vom Verein erhalten" name="emailNotifications" defaultChecked={emailNotifications} />
      <SubmitButton>Profil speichern</SubmitButton>
    </ActionForm>
  );
}

export function PasswordForm() {
  return (
    <ActionForm action={changePassword} resetOnOk>
      <Input label="Aktuelles Passwort" name="current" type="password" autoComplete="current-password" required />
      <FormGrid>
        <Input label="Neues Passwort" name="password" type="password" autoComplete="new-password" required minLength={10} />
        <Input label="Wiederholen" name="confirm" type="password" autoComplete="new-password" required />
      </FormGrid>
      <SubmitButton>Passwort ändern</SubmitButton>
    </ActionForm>
  );
}

export function MfaPolicyForm({ policy }: { policy: string }) {
  return (
    <ActionForm action={updateMfaPolicy}>
      <Select
        label="Wer muss einen zweiten Faktor (App oder Passkey) verwenden?"
        name="mfaPolicy"
        defaultValue={policy}
        options={[
          { value: "OPTIONAL", label: "Niemand – jede Person entscheidet selbst" },
          { value: "BOARD", label: "Alle Vorstandszugänge (empfohlen)" },
          { value: "ALL", label: "Alle, auch Mitglieder" },
        ]}
        hint="Wer noch keinen zweiten Faktor hat, wird bei der nächsten Seite zur Einrichtung aufgefordert."
      />
      <SubmitButton>Speichern</SubmitButton>
    </ActionForm>
  );
}

export function FeaturesForm({ enabled, joinIntro, joinUrl }: { enabled: string[]; joinIntro: string; joinUrl: string }) {
  return (
    <ActionForm action={updateFeatures}>
      <div className="space-y-3">
        {FEATURES.map((f) => (
          <Checkbox key={f.key} name="features" value={f.key} label={f.label} hint={f.description} defaultChecked={enabled.includes(f.key)} />
        ))}
      </div>
      <Textarea
        label="Einleitung zum Beitrittsformular (optional)"
        name="joinIntro"
        defaultValue={joinIntro}
        rows={3}
        placeholder="z. B. Schön, dass du bei uns mitmachen willst! Wir melden uns innerhalb einer Woche."
        hint={`Steht über dem Formular unter ${joinUrl}`}
      />
      <SubmitButton>Zusatzfunktionen speichern</SubmitButton>
    </ActionForm>
  );
}
