/** What the board reads after a mailing. Kept apart from the sending so it can be tested on its own. */
export type MailingNumbers = { total: number; sent: number; failed: number; done: boolean };

export function mailingSummary(result: MailingNumbers, what = "Nachricht"): { text: string; tone: "success" | "error"; done: boolean } {
  const people = (n: number) => (n === 1 ? "1 Mitglied" : `${n} Mitglieder`);
  if (!result.done) {
    return { text: `Der Versand an ${people(result.total)} läuft noch. Den Stand siehst du im Versandprotokoll.`, tone: "success", done: false };
  }
  if (result.failed) {
    return {
      text: `${result.sent} von ${result.total} E-Mails gesendet, ${result.failed} fehlgeschlagen. Im Versandprotokoll siehst du, an wen, und kannst genau diese erneut senden.`,
      tone: "error",
      done: true,
    };
  }
  return { text: `${what} an ${people(result.sent)} gesendet.`, tone: "success", done: true };
}

export const MAILING_KIND_LABELS = {
  CIRCULAR: "Rundschreiben",
  EVENT: "Einladung zum Termin",
  MEETING: "Einladung zur Versammlung",
  SINGLE: "Nachricht an ein Mitglied",
} as const;

/** A mail the provider took and that came back afterwards (the line is "failed" then). */
export const BOUNCED_LABEL = "Nicht zustellbar";

export const DELIVERY_LABELS = { PENDING: "Wartet", SENDING: "Wird gesendet", SENT: "Gesendet", FAILED: "Fehlgeschlagen" } as const;
