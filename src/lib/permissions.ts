import type { Role } from "@prisma/client";

export const PERMISSIONS = [
  "members:read",
  "members:write",
  "fees:write",
  "finance:read",
  "finance:write",
  "invoices:write",
  "events:read",
  "events:write",
  "notes:read",
  "notes:write",
  "docs:read",
  "docs:write",
  "mail:send",
  "club:manage",
  "audit:write",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const READ_ALL: Permission[] = ["members:read", "finance:read", "events:read", "notes:read", "docs:read"];

const MATRIX: Record<Role, Permission[]> = {
  // auditing is reserved for the auditors: the board must not tick off its own bookings
  ADMIN: PERMISSIONS.filter((p) => p !== "audit:write"),
  KASSIER: [...READ_ALL, "finance:write", "fees:write", "invoices:write"],
  SCHRIFTFUEHRER: [...READ_ALL, "members:write", "events:write", "notes:write", "docs:write", "mail:send"],
  VORSTAND: READ_ALL,
  // § 21 VerG: independent auditors see the money and the minutes, change nothing but their own audit
  RECHNUNGSPRUEFER: ["members:read", "finance:read", "notes:read", "docs:read", "audit:write"],
  MITGLIED: [],
};

/** Roles that can be given to a login in the settings (everything above a plain member). */
export const STAFF_ROLES = ["ADMIN", "KASSIER", "SCHRIFTFUEHRER", "VORSTAND", "RECHNUNGSPRUEFER"] as const;

export function can(role: Role, permission: Permission) {
  return MATRIX[role].includes(permission);
}

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Vereins-Admin",
  KASSIER: "Kassier",
  SCHRIFTFUEHRER: "Schriftführer",
  VORSTAND: "Vorstand",
  RECHNUNGSPRUEFER: "Rechnungsprüfer",
  MITGLIED: "Mitglied",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  ADMIN: "Darf alles, auch Benutzer und Vereinsdaten verwalten",
  KASSIER: "Verwaltet Finanzen und Mitgliedsbeiträge, sieht alles andere",
  SCHRIFTFUEHRER: "Verwaltet Mitglieder, Inventar, Termine, Notizen, Versammlungen, Dokumente und Nachrichten",
  VORSTAND: "Sieht alle Bereiche, ändert nichts",
  RECHNUNGSPRUEFER: "Prüft die Finanzen eines Jahres und schreibt den Prüfbericht, sieht Mitglieder, Protokolle und Dokumente",
  MITGLIED: "Nur der eigene Mitgliederbereich",
};
