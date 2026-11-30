import { viennaDateString } from "@/lib/format";

export const RESULT_LABELS = { ANGENOMMEN: "angenommen", ABGELEHNT: "abgelehnt", VERTAGT: "vertagt" } as const;
export const RESULT_TONES = { ANGENOMMEN: "ok", ABGELEHNT: "danger", VERTAGT: "warn" } as const;

/** Whole calendar days (Vienna) from today until the meeting day. */
export function daysUntil(startsAt: Date, now = new Date()) {
  const a = Date.parse(`${viennaDateString(now)}T00:00:00Z`);
  const b = Date.parse(`${viennaDateString(startsAt)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

/** Latest day the invitation has to go out to keep the notice period of the statutes. */
export function inviteBy(startsAt: Date, noticeDays: number) {
  const day = new Date(`${viennaDateString(startsAt)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - noticeDays);
  return day;
}

/** Agenda text → numbered items (one per line, leading numbers or bullets removed). */
export function agendaItems(agenda: string) {
  return agenda
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(\d+[.)]|[-*•])\s*/, "").trim())
    .filter(Boolean);
}

export const DEFAULT_AGENDA = [
  "Begrüßung und Feststellung der Beschlussfähigkeit",
  "Genehmigung des Protokolls der letzten Generalversammlung",
  "Bericht des Obmanns / der Obfrau",
  "Bericht des Kassiers",
  "Bericht der Rechnungsprüfer und Entlastung des Vorstands",
  "Neuwahl des Vorstands",
  "Festsetzung der Mitgliedsbeiträge",
  "Allfälliges",
].join("\n");

export function invitationText(p: { club: string; title: string; when: string; location: string | null; agenda: string }) {
  const items = agendaItems(p.agenda)
    .map((t, i) => `${i + 1}. ${t}`)
    .join("\n");
  return `Liebe/r {{vorname}},

wir laden dich herzlich zur ${p.title} des ${p.club} ein.

Wann: ${p.when}${p.location ? `\nWo: ${p.location}` : ""}

Tagesordnung:
${items}

Anträge an die Versammlung bitte rechtzeitig vorher schriftlich an den Vorstand.

Wir freuen uns auf dein Kommen!
Der Vorstand`;
}
