import { describe, expect, it } from "vitest";
import { failureFromEvent, failureReport, REPORT_MAX_LINES, signLettermintBody, verifyLettermintSignature } from "./delivery-events";

const secret = "whsec_test-0123456789";
const now = Date.UTC(2027, 0, 4, 9, 0, 0);

describe("signature of a delivery report", () => {
  const body = JSON.stringify({ id: "d1", event: "message.hard_bounced", data: { message_id: "m1" } });
  const header = signLettermintBody(body, secret, now);

  it("accepts a body signed with the webhook's secret", () => {
    expect(header).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
    expect(verifyLettermintSignature(body, header, secret, now)).toEqual({ ok: true });
    // some minutes of delay and clock drift are fine
    expect(verifyLettermintSignature(body, header, secret, now + 4 * 60_000)).toEqual({ ok: true });
  });
  it("refuses a changed body, another secret and a missing or broken header", () => {
    expect(verifyLettermintSignature(body.replace("m1", "m2"), header, secret, now)).toEqual({ ok: false, reason: "mismatch" });
    expect(verifyLettermintSignature(body, header, "whsec_other", now)).toEqual({ ok: false, reason: "mismatch" });
    expect(verifyLettermintSignature(body, null, secret, now)).toEqual({ ok: false, reason: "missing" });
    expect(verifyLettermintSignature(body, "v1=abc", secret, now)).toEqual({ ok: false, reason: "malformed" });
    expect(verifyLettermintSignature(body, "t=abc,v1=" + "0".repeat(64), secret, now)).toEqual({ ok: false, reason: "malformed" });
  });
  it("refuses a recorded request played again later", () => {
    expect(verifyLettermintSignature(body, header, secret, now + 6 * 60_000)).toEqual({ ok: false, reason: "expired" });
    expect(verifyLettermintSignature(body, header, secret, now - 6 * 60_000)).toEqual({ ok: false, reason: "expired" });
  });
  it("matches the documented scheme: HMAC-SHA256 of '<t>.<body>', hex", () => {
    // computed independently: printf '1700000000.{"a":1}' | openssl dgst -sha256 -hmac whsec_abc
    expect(signLettermintBody('{"a":1}', "whsec_abc", 1_700_000_000_000)).toBe(
      "t=1700000000,v1=3b843bacfb18cc5554542fdcc84d815b399c52758e508a6fcecf0a2af4efea2b",
    );
  });
});

describe("events that mean a mail did not arrive", () => {
  const event = (name: string, data: Record<string, unknown>) => ({
    id: "x",
    event: name,
    timestamp: "2027-01-04T09:00:00Z",
    data: { message_id: "msg-1", ...data },
  });

  it("reads a hard bounce with the server's answer in plain words", () => {
    const failure = failureFromEvent(
      event("message.hard_bounced", {
        recipient: "user1@verein.at",
        response: { status_code: 550, enhanced_status_code: "5.1.1", content: "5.1.1 The email account that you tried to reach does not exist." },
        metadata: { delivery: "line-1", attempt: "2" },
      }),
    );
    expect(failure).toEqual({
      messageId: "msg-1",
      deliveryId: "line-1",
      attempt: 2,
      recipient: "user1@verein.at",
      reason: "Diese Adresse gibt es nicht. Antwort des Mail-Servers: „550 5.1.1 The email account that you tried to reach does not exist.“",
    });
  });
  it("tells a full mailbox, a dead domain and a refusal apart", () => {
    const reason = (response: Record<string, unknown>) => failureFromEvent(event("message.hard_bounced", { response }))?.reason;
    expect(reason({ status_code: 552, enhanced_status_code: "5.2.2", content: "Mailbox full" })).toContain("Das Postfach ist voll.");
    expect(reason({ status_code: 550, enhanced_status_code: "5.4.4", content: "Host not found" })).toContain("Die Domain der Adresse gibt es nicht");
    expect(reason({ status_code: 554, enhanced_status_code: "5.7.1", content: "Message blocked as spam" })).toContain("hat die E-Mail abgelehnt");
    expect(reason({})).toBe("Die E-Mail konnte nicht zugestellt werden.");
  });
  it("explains addresses the provider no longer sends to, given-up mails and spam verdicts", () => {
    expect(failureFromEvent(event("message.suppressed", { recipient: "a@b.at", reason: "hard_bounce" }))?.reason).toContain(
      "weil eine frühere E-Mail dorthin nicht zustellbar war",
    );
    expect(failureFromEvent(event("message.suppressed", { reason: "something_new" }))?.reason).toContain("Sperrliste");
    expect(failureFromEvent(event("message.failed", { reason: "TLS required but not offered", reason_code: "enforced_tls_failed" }))?.reason).toBe(
      "Der Mail-Dienst hat die Zustellung aufgegeben. Grund: „TLS required but not offered“",
    );
    expect(failureFromEvent(event("message.policy_rejected", { score: 12 }))?.reason).toContain("als Spam eingestuft");
  });
  it("ignores everything else: delivered, a soft bounce (tried again), tests and nonsense", () => {
    expect(failureFromEvent(event("message.delivered", { recipient: "a@b.at" }))).toBeNull();
    expect(failureFromEvent(event("message.soft_bounced", { recipient: "a@b.at" }))).toBeNull();
    expect(failureFromEvent({ event: "webhook.test", test: true, data: { message: "This is a test webhook delivery" } })).toBeNull();
    expect(failureFromEvent({ event: "message.hard_bounced", data: {} })).toBeNull();
    expect(failureFromEvent(null)).toBeNull();
    expect(failureFromEvent("message.hard_bounced")).toBeNull();
  });
  it("keeps a very long server answer short", () => {
    const failure = failureFromEvent(event("message.hard_bounced", { response: { status_code: 550, content: "x".repeat(1000) } }));
    expect(failure!.reason.length).toBeLessThan(300);
  });
});

describe("summary for the sender", () => {
  const base = {
    greeting: "Anna",
    kind: "Rundschreiben",
    subject: "Sommerfest",
    sentOn: "04.01.2027",
    total: 120,
    followUp: false,
    url: "https://mv.example.at/nachrichten/versand/abc",
  };
  it("lists who did not get the mail and why, with the way to the delivery log", () => {
    const mail = failureReport({
      ...base,
      lines: [
        { name: "Max Muster", email: "user1@verein.at", reason: "Diese Adresse gibt es nicht." },
        { name: "Eva Beispiel", email: "eva@voll.at", reason: "Das Postfach ist voll." },
      ],
    });
    expect(mail.subject).toBe("Nicht zugestellt: 2 E-Mails – Sommerfest");
    expect(mail.text).toContain("Hallo Anna,");
    expect(mail.text).toContain("von „Sommerfest“ (Rundschreiben vom 04.01.2027, 120 Empfänger) sind 2 E-Mails nicht angekommen:");
    expect(mail.text).toContain("– Max Muster <user1@verein.at>\n  Diese Adresse gibt es nicht.");
    expect(mail.text).toContain("– Eva Beispiel <eva@voll.at>\n  Das Postfach ist voll.");
    expect(mail.text).toContain("https://mv.example.at/nachrichten/versand/abc");
  });
  it("speaks of one mail in the singular, and of later ones as further", () => {
    const line = { name: "Max Muster", email: "user1@verein.at", reason: "Diese Adresse gibt es nicht." };
    expect(failureReport({ ...base, total: 1, lines: [line] }).text).toContain("(Rundschreiben vom 04.01.2027, 1 Empfänger) ist 1 E-Mail nicht angekommen:");
    const later = failureReport({ ...base, followUp: true, lines: [line] });
    expect(later.subject).toBe("Nicht zugestellt: 1 E-Mail – Sommerfest");
    expect(later.text).toContain("ist eine weitere E-Mail nicht angekommen:");
  });
  it("does not grow without bound", () => {
    const lines = Array.from({ length: REPORT_MAX_LINES + 15 }, (_, i) => ({
      name: `Mitglied ${i}`,
      email: `m${i}@demo.at`,
      reason: "Diese Adresse gibt es nicht.",
    }));
    const mail = failureReport({ ...base, lines });
    expect(mail.text).toContain(`Mitglied ${REPORT_MAX_LINES - 1} <`);
    expect(mail.text).not.toContain(`Mitglied ${REPORT_MAX_LINES} <`);
    expect(mail.text).toContain("… und 15 weitere, alle im Versandprotokoll.");
  });
});
