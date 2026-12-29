import { z } from "zod";
import { zf } from "@/lib/form";
import { bicField, ibanField } from "@/lib/sepa";

export const memberSchema = z.object({
  firstName: zf.text("Vorname", 80),
  lastName: zf.text("Nachname", 80),
  email: zf.email(),
  phone: zf.optText(50),
  birthday: zf.optDate(),
  birthdayMail: zf.checkbox(),
  street: zf.optText(200),
  zip: zf.optText(20),
  city: zf.optText(120),
  joinedAt: zf.optDate(),
  leftAt: zf.optDate(),
  status: z.enum(["AKTIV", "PASSIV", "EHRENMITGLIED", "AUSGETRETEN"]),
  function: zf.optText(80),
  fee: zf.money("Mitgliedsbeitrag"),
  feeCategoryId: zf.optText(40),
  notes: zf.optText(5000),
  sepaIban: ibanField(),
  sepaBic: bicField(),
  sepaHolder: zf.optText(70),
  sepaMandateDate: zf.optDate(),
});

export const STATUS_LABELS = { AKTIV: "Aktiv", PASSIV: "Passiv", EHRENMITGLIED: "Ehrenmitglied", AUSGETRETEN: "Ausgetreten" } as const;
export const STATUS_TONES = { AKTIV: "ok", PASSIV: "neutral", EHRENMITGLIED: "loden", AUSGETRETEN: "danger" } as const;
