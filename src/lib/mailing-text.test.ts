import { describe, expect, it } from "vitest";
import { mailingSummary } from "./mailing-text";

describe("mailingSummary", () => {
  it("reports a finished mailing", () => {
    expect(mailingSummary({ total: 12, sent: 12, failed: 0, done: true })).toEqual({
      text: "Nachricht an 12 Mitglieder gesendet.",
      tone: "success",
      done: true,
    });
    expect(mailingSummary({ total: 1, sent: 1, failed: 0, done: true }, "Einladung").text).toBe("Einladung an 1 Mitglied gesendet.");
  });
  it("names failures and where to send again", () => {
    const s = mailingSummary({ total: 12, sent: 10, failed: 2, done: true });
    expect(s.tone).toBe("error");
    expect(s.text).toContain("10 von 12 E-Mails gesendet, 2 fehlgeschlagen");
    expect(s.text).toContain("Versandprotokoll");
  });
  it("does not claim success while mails are still waiting", () => {
    const s = mailingSummary({ total: 400, sent: 30, failed: 0, done: false });
    expect(s.done).toBe(false);
    expect(s.text).toBe("Der Versand an 400 Mitglieder läuft noch. Den Stand siehst du im Versandprotokoll.");
  });
});
