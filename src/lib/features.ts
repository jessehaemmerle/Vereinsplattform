import type { ClubFeature } from "@prisma/client";

/** Optional features each club switches on itself in the settings. */
export const FEATURES: { key: ClubFeature; label: string; description: string }[] = [
  {
    key: "BEITRITT",
    label: "Online-Beitritt",
    description: "Ein öffentliches Formular für neue Mitglieder. Der Vorstand nimmt Anträge mit einem Klick an oder lehnt sie ab.",
  },
  {
    key: "GRUPPEN",
    label: "Gruppen und Abteilungen",
    description: "Register, Mannschaften oder Jugend: Termine, Rundmails und Anwesenheit lassen sich je Gruppe steuern.",
  },
  {
    key: "DIENSTPLAENE",
    label: "Helfer- und Dienstpläne",
    description: "Schichten für Feste und Veranstaltungen, in die sich Mitglieder selbst eintragen. Am Vortag kommt eine Erinnerung.",
  },
  {
    key: "EHRUNGEN",
    label: "Jubiläen und Ehrungen",
    description: "Runde Geburtstage und Mitgliedsjubiläen erscheinen in der Übersicht, verliehene Ehrungen stehen beim Mitglied.",
  },
];

export const FEATURE_LABELS = Object.fromEntries(FEATURES.map((f) => [f.key, f.label])) as Record<ClubFeature, string>;

export function hasFeature(club: { features: ClubFeature[] } | null | undefined, feature: ClubFeature) {
  return !!club?.features.includes(feature);
}
