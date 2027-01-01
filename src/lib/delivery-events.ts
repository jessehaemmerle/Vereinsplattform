import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Delivery reports of the mail provider (Lettermint webhooks). "Sent" only means the provider took the mail;
 * whether the recipient's server accepted it comes back later as an event. Kept free of database and network so
 * it can be tested on its own.
 */

/** A report older or newer than this is refused: a recorded request cannot be replayed later. */
export const SIGNATURE_TOLERANCE_SECONDS = 300;

export type SignatureCheck = { ok: true } | { ok: false; reason: "missing" | "malformed" | "expired" | "mismatch" };

/**
 * Lettermint signs every delivery: header `t=<unix seconds>,v1=<hex>`, where v1 is the HMAC-SHA256 of
 * "<t>.<raw body>" with the webhook's signing secret (used as it is, including its "whsec_" prefix).
 */
export function verifyLettermintSignature(rawBody: string, header: string | null | undefined, secret: string, now = Date.now()): SignatureCheck {
  if (!header) return { ok: false, reason: "missing" };
  const parts = new Map(
    header.split(",").map((part) => {
      const at = part.indexOf("=");
      return [part.slice(0, at).trim(), part.slice(at + 1).trim()] as const;
    }),
  );
  const timestamp = parts.get("t") ?? "";
  const signature = parts.get("v1") ?? "";
  if (!/^\d{1,12}$/.test(timestamp) || !/^[0-9a-f]{64}$/i.test(signature)) return { ok: false, reason: "malformed" };
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return { ok: false, reason: "mismatch" };
  if (Math.abs(now / 1000 - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS) return { ok: false, reason: "expired" };
  return { ok: true };
}

/** The header a delivery with this body carries (used by tests and by a trial delivery from the command line). */
export function signLettermintBody(rawBody: string, secret: string, now = Date.now()) {
  const timestamp = Math.floor(now / 1000);
  return `t=${timestamp},v1=${createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex")}`;
}

export type DeliveryFailure = {
  /** the provider's id of the mail (answer to the send request) */
  messageId: string;
  /** our line and attempt, sent along as metadata: finds the line if the report overtakes the note of the id */
  deliveryId: string | null;
  attempt: number | null;
  recipient: string | null;
  /** plain words for the board, with the answer of the recipient's mail server where there is one */
  reason: string;
};

/** Events that mean "this mail did not and will not arrive". A soft bounce is not one: the provider keeps trying. */
export const FAILURE_EVENTS = ["message.hard_bounced", "message.failed", "message.suppressed", "message.policy_rejected"] as const;

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const record = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** What the recipient's server answered, short enough for a table cell. */
function serverAnswer(response: Record<string, unknown>) {
  const content = text(response.content)?.replace(/\s+/g, " ");
  const status = typeof response.status_code === "number" ? String(response.status_code) : text(response.status_code);
  if (!content) return null;
  const answer = status && !content.startsWith(status) ? `${status} ${content}` : content;
  return answer.length > 160 ? `${answer.slice(0, 159)}…` : answer;
}

function bounceReason(response: Record<string, unknown>) {
  const code = text(response.enhanced_status_code) ?? "";
  const content = (text(response.content) ?? "").toLowerCase();
  const says = (pattern: RegExp) => pattern.test(content);
  let plain = "Die E-Mail konnte nicht zugestellt werden.";
  if (/^5\.2\.2$/.test(code) || says(/mailbox (is )?full|over quota|quota exceeded|out of storage/)) plain = "Das Postfach ist voll.";
  else if (/^5\.2\.1$/.test(code) || says(/disabled|inactive|suspended|deactivated/)) plain = "Das Postfach ist stillgelegt.";
  else if (/^5\.1\.2$|^5\.4\.4$|^5\.1\.8$/.test(code) || says(/domain .*(not found|does not exist)|no mx|host .*not found|nxdomain/))
    plain = "Die Domain der Adresse gibt es nicht oder sie nimmt keine E-Mails an.";
  else if (
    /^5\.1\.(1|3|6|10)$/.test(code) ||
    says(/does not exist|user unknown|unknown user|no such user|mailbox not found|recipient .*rejected|invalid recipient/)
  )
    plain = "Diese Adresse gibt es nicht.";
  else if (/^5\.7\./.test(code) || says(/spam|blocked|blacklist|policy|denied/)) plain = "Der Mail-Server des Empfängers hat die E-Mail abgelehnt.";
  const answer = serverAnswer(response);
  return answer ? `${plain} Antwort des Mail-Servers: „${answer}“` : plain;
}

const SUPPRESSION_REASONS: Record<string, string> = {
  hard_bounce: "An diese Adresse wird nicht mehr gesendet, weil eine frühere E-Mail dorthin nicht zustellbar war.",
  spam_complaint: "An diese Adresse wird nicht mehr gesendet, weil von dort eine frühere E-Mail als Spam gemeldet wurde.",
  unsubscribe: "An diese Adresse wird nicht mehr gesendet, weil sie sich von E-Mails abgemeldet hat.",
  unsubscribed: "An diese Adresse wird nicht mehr gesendet, weil sie sich von E-Mails abgemeldet hat.",
  disposable_email: "Wegwerf-Adressen beliefert der Mail-Dienst nicht.",
  invalid_tld: "Die Endung dieser Adresse gibt es nicht.",
};

/** The failure an event reports, or null for every other event (delivered, opened, test …). */
export function failureFromEvent(payload: unknown): DeliveryFailure | null {
  const envelope = record(payload);
  const event = text(envelope.event);
  if (!event || !(FAILURE_EVENTS as readonly string[]).includes(event)) return null;
  const data = record(envelope.data);
  const messageId = text(data.message_id);
  if (!messageId) return null;
  const metadata = record(data.metadata);
  const attempt = Number(text(metadata.attempt));
  let reason: string;
  if (event === "message.hard_bounced") reason = bounceReason(record(data.response));
  else if (event === "message.suppressed")
    reason = SUPPRESSION_REASONS[text(data.reason) ?? ""] ?? "An diese Adresse sendet der Mail-Dienst nicht: sie steht auf seiner Sperrliste.";
  else if (event === "message.policy_rejected") reason = "Der Mail-Dienst hat die E-Mail als Spam eingestuft und nicht verschickt.";
  else {
    const detail = text(data.reason);
    reason = `Der Mail-Dienst hat die Zustellung aufgegeben.${detail ? ` Grund: „${detail.length > 160 ? `${detail.slice(0, 159)}…` : detail}“` : ""}`;
  }
  return {
    messageId,
    deliveryId: text(metadata.delivery),
    attempt: Number.isInteger(attempt) && attempt > 0 ? attempt : null,
    recipient: text(data.recipient),
    reason,
  };
}

export type FailureReportLine = { name: string; email: string; reason: string };

/** At most this many names in the mail; the rest is one click away in the delivery log. */
export const REPORT_MAX_LINES = 40;

/** The summary the sender of a mailing gets: who did not get it and why, and what to do about it. */
export function failureReport(input: {
  greeting: string;
  /** e.g. "Rundschreiben" */
  kind: string;
  subject: string;
  sentOn: string;
  total: number;
  lines: FailureReportLine[];
  /** an earlier summary of this mailing went out already: these came in later */
  followUp: boolean;
  url: string;
}): { subject: string; text: string } {
  const n = input.lines.length;
  const count = n === 1 ? "1 E-Mail" : `${n} E-Mails`;
  const shown = input.lines.slice(0, REPORT_MAX_LINES);
  const list = shown.map((line) => `– ${line.name} <${line.email}>\n  ${line.reason}`).join("\n\n");
  const more = n > shown.length ? `\n\n… und ${n - shown.length} weitere, alle im Versandprotokoll.` : "";
  const opening = input.followUp
    ? `zu „${input.subject}“ (${input.kind} vom ${input.sentOn}) ${n === 1 ? "ist eine weitere E-Mail" : `sind ${n} weitere E-Mails`} nicht angekommen:`
    : `von „${input.subject}“ (${input.kind} vom ${input.sentOn}, ${input.total === 1 ? "1 Empfänger" : `${input.total} Empfänger`}) ${
        n === 1 ? "ist 1 E-Mail" : `sind ${n} E-Mails`
      } nicht angekommen:`;
  return {
    subject: `Nicht zugestellt: ${count} – ${input.subject}`.slice(0, 200),
    text: [
      `Hallo ${input.greeting},`,
      opening,
      `${list}${more}`,
      "Was du tun kannst: Stimmt eine Adresse nicht, korrigiere sie beim Mitglied. Im Versandprotokoll sendest du danach genau an diese Personen noch einmal:",
      input.url,
      "Diese Nachricht kommt automatisch, weil du den Versand ausgelöst hast.",
    ].join("\n\n"),
  };
}
