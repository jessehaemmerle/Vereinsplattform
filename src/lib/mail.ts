import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import { platformName } from "@/lib/platform";

let transporter: Transporter | null = null;

/**
 * nodemailer waits up to 2 minutes for a connection and 10 minutes for answers by default: a blocked port or a
 * wrong SMTP_SECURE then looks like a button that never finishes. We give up after SMTP_TIMEOUT_SECONDS (15).
 */
function timeoutMs() {
  const seconds = Number(process.env.SMTP_TIMEOUT_SECONDS);
  return (Number.isFinite(seconds) && seconds > 0 ? seconds : 15) * 1000;
}

function getTransporter() {
  if (!transporter) {
    const timeout = timeoutMs();
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST ?? "localhost",
      port: Number(process.env.SMTP_PORT ?? 1025),
      secure: process.env.SMTP_SECURE === "true",
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
      connectionTimeout: timeout,
      greetingTimeout: timeout,
      dnsTimeout: timeout,
      socketTimeout: timeout * 2, // sending attachments takes a moment longer
    });
  }
  return transporter;
}

/** Port and encryption that do not belong together – the most common cause of a hanging connection. */
export function smtpConfigHint(port = Number(process.env.SMTP_PORT), secure = process.env.SMTP_SECURE === "true") {
  if (port === 465 && !secure) return " Port 465 braucht SMTP_SECURE=true.";
  if ((port === 587 || port === 25 || port === 2525) && secure)
    return ` Port ${port} braucht SMTP_SECURE=false (die Verschlüsselung wird dort per STARTTLS ausgehandelt).`;
  if (port === 25) return " Viele Hoster sperren ausgehend Port 25 – nimm Port 587 (SMTP_SECURE=false) oder 465 (SMTP_SECURE=true).";
  return "";
}

/**
 * Lettermint's HTTPS API instead of SMTP: for servers whose hoster blocks outgoing mail ports (25/465/587).
 * Active as soon as LETTERMINT_API_TOKEN (project token) is set; SMTP_* are then ignored.
 */
const lettermintToken = () => process.env.LETTERMINT_API_TOKEN?.trim() || null;
const lettermintUrl = () => (process.env.LETTERMINT_API_URL ?? "https://api.lettermint.co/v1").replace(/\/$/, "");

/** Error of the Lettermint API, with the HTTP status for a plain-language explanation. */
export class MailApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "MailApiError";
  }
}

async function lettermint(path: string, init: RequestInit) {
  let res: Response;
  try {
    res = await fetch(`${lettermintUrl()}${path}`, {
      ...init,
      headers: { "x-lettermint-token": lettermintToken() ?? "", accept: "application/json", ...init.headers },
      signal: AbortSignal.timeout(timeoutMs() * 2),
    });
  } catch (error) {
    const timedOut = (error as Error).name === "TimeoutError" || (error as Error).name === "AbortError";
    throw new MailApiError(0, timedOut ? "ETIMEDOUT" : `Lettermint nicht erreichbar: ${(error as Error).message}`);
  }
  if (res.ok) return res;
  const body = await res.text();
  let message = body.slice(0, 300);
  try {
    const json = JSON.parse(body) as { message?: string; error?: { message?: string }; errors?: Record<string, string[]> };
    const details = json.errors ? Object.values(json.errors).flat().join(" ") : "";
    message = [json.error?.message ?? json.message, details].filter(Boolean).join(" ");
  } catch {
    // not JSON: keep the text
  }
  throw new MailApiError(res.status, message || `HTTP ${res.status}`);
}

async function sendViaLettermint(message: {
  from: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  attachments?: Mail["attachments"];
  metadata?: Mail["metadata"];
}) {
  const res = await lettermint("/send", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      from: message.from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
      html: message.html,
      ...(message.replyTo ? { reply_to: [message.replyTo] } : {}),
      ...(process.env.LETTERMINT_ROUTE ? { route: process.env.LETTERMINT_ROUTE } : {}),
      // comes back with every delivery report of this mail (not added to the mail itself)
      ...(message.metadata ? { metadata: message.metadata } : {}),
      ...(message.attachments?.length
        ? {
            attachments: message.attachments.map((a) => ({
              filename: a.filename,
              content: a.content.toString("base64"),
              ...(a.contentType ? { content_type: a.contentType } : {}),
            })),
          }
        : {}),
    }),
  });
  // the id under which later delivery reports name this mail
  const answer = (await res.json().catch(() => null)) as { message_id?: unknown } | null;
  return typeof answer?.message_id === "string" ? answer.message_id : null;
}

export function mailConfigured() {
  return !!lettermintToken() || !!process.env.SMTP_HOST;
}

/** Signing secret of the Lettermint webhook that reports mails which did not arrive. */
export const deliveryReportSecret = () => process.env.LETTERMINT_WEBHOOK_SECRET?.trim() || null;

/** How this server learns about mails that came back: "webhook" (Lettermint reports them), "missing" (Lettermint without the webhook), or "none" (SMTP or no mail server: bounces go to the sender address). */
export function deliveryReports(): "webhook" | "missing" | "none" {
  if (!lettermintToken()) return "none";
  return deliveryReportSecret() ? "webhook" : "missing";
}

/** Per-club look of outgoing mail (white label). */
export type MailBrand = { name: string; senderName: string; color: string; logoUrl: string | null; footer: string | null; replyTo: string | null };

export type Mail = {
  to: string;
  subject: string;
  text: string;
  replyTo?: string | null;
  brand?: MailBrand | null;
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
  /** short values the mail provider hands back with its delivery reports (Lettermint only) */
  metadata?: Record<string, string>;
};

const PLATFORM_NAME = platformName();

/** From header: the club's sender name with the platform's verified address (keeps SPF/DKIM intact). */
export function fromHeader(brand?: MailBrand | null) {
  const configured = process.env.MAIL_FROM ?? process.env.SMTP_FROM ?? `${PLATFORM_NAME} <noreply@localhost>`;
  if (!brand) return configured;
  const address = configured.match(/<([^>]+)>/)?.[1] ?? configured.trim();
  const name = brand.senderName.replace(/["\\\r\n<>]/g, "").slice(0, 80);
  return `"${name}" <${address}>`;
}

/** Sends one mail. Returns the provider's id of it where there is one (Lettermint), for its delivery reports. */
export async function sendMail(mail: Mail): Promise<string | null> {
  if (!mailConfigured()) {
    // Without a mail server nothing can fail. This reserved address lets tests and local trials see a failed delivery.
    if (mail.to.endsWith("@fehler.invalid")) throw new Error("550 Postfach nicht gefunden (Test-Adresse fehler.invalid)");
    // the body may contain password links – only print it during local development
    const body = process.env.NODE_ENV === "production" ? "" : `\n${mail.text}`;
    console.warn(`[mail] SMTP nicht konfiguriert – E-Mail an ${mail.to} nicht gesendet: ${mail.subject}${body}`);
    return null;
  }
  const message = {
    from: fromHeader(mail.brand),
    to: mail.to,
    subject: mail.subject,
    text: mail.brand?.footer ? `${mail.text}\n\n--\n${mail.brand.footer}` : mail.text,
    html: renderHtml(mail.text, mail.brand),
    replyTo: mail.replyTo ?? mail.brand?.replyTo ?? undefined,
    attachments: mail.attachments,
  };
  if (lettermintToken()) return sendViaLettermint({ ...message, metadata: mail.metadata });
  await getTransporter().sendMail(message);
  return null;
}

/**
 * Sends and reports failure instead of throwing – for mails that follow a change already saved
 * (a broken mail server must not make a successful action look failed).
 */
export async function trySendMail(mail: Mail): Promise<boolean> {
  try {
    await sendMail(mail);
    return true;
  } catch (error) {
    console.error(`[mail] Versand an ${mail.to} fehlgeschlagen`, error);
    return false;
  }
}

/** Plain-language reason for a mail server error (shown to platform admins when testing the setup). */
export function describeMailError(error: unknown) {
  if (error instanceof MailApiError) {
    if (error.status === 0 && error.message === "ETIMEDOUT") return "Keine Antwort von Lettermint – ist ausgehendes HTTPS (Port 443) erlaubt?";
    if (error.status === 0) return error.message;
    if (error.status === 401) return "Lettermint lehnt den API-Token ab – LETTERMINT_API_TOKEN prüfen (Projekt-Token aus den Projekteinstellungen).";
    if (error.status === 403) return `Lettermint verweigert den Versand: ${error.message}`;
    if (error.status === 422)
      return `Lettermint lehnt die E-Mail ab: ${error.message} Ist die Absenderadresse (MAIL_FROM/SMTP_FROM) in Lettermint als Domain bestätigt?`;
    if (error.status === 429) return "Lettermint meldet zu viele E-Mails auf einmal – später erneut versuchen.";
    return `Lettermint-Fehler ${error.status}: ${error.message}`;
  }
  const e = error as { code?: string; responseCode?: number; message?: string };
  // nodemailer often wraps the network error as ESOCKET and keeps the original code only in the message
  const has = (code: string) => e.code === code || (e.message ?? "").includes(code);
  if (has("ECONNREFUSED")) return "Der Mailserver lehnt die Verbindung ab – stimmen SMTP_HOST und SMTP_PORT?";
  if (has("ENOTFOUND") || has("EAI_AGAIN") || e.code === "EDNS") return "Der Mailserver wurde nicht gefunden – SMTP_HOST prüfen.";
  if (has("wrong version number") || has("packet length too long") || has("ERR_SSL"))
    return `Verschlüsselung passt nicht zum Port.${smtpConfigHint() || " SMTP_SECURE prüfen: true für Port 465, false für 587."}`;
  if (has("ETIMEDOUT") || e.code === "ESOCKET" || e.code === "ECONNECTION")
    return `Keine Antwort vom Mailserver (Port ${process.env.SMTP_PORT ?? "?"}).${smtpConfigHint() || " Ist der Port ausgehend gesperrt? Port und SMTP_SECURE prüfen."}`;
  if (e.code === "EAUTH" || e.responseCode === 535) return "Anmeldung am Mailserver fehlgeschlagen – SMTP_USER und SMTP_PASSWORD prüfen.";
  if (e.responseCode === 550 || e.responseCode === 553) return "Der Mailserver akzeptiert die Absenderadresse nicht – SMTP_FROM prüfen.";
  return e.message ?? String(error);
}

export async function verifyMailSetup() {
  if (!mailConfigured())
    return { ok: false, message: "Weder LETTERMINT_API_TOKEN noch SMTP_HOST ist gesetzt – E-Mails werden nur ins Server-Log geschrieben." };
  if (lettermintToken()) {
    try {
      await lettermint("/ping", { method: "GET" });
      return { ok: true, message: "Verbindung zu Lettermint funktioniert." };
    } catch (error) {
      return { ok: false, message: describeMailError(error) };
    }
  }
  try {
    await getTransporter().verify();
    return { ok: true, message: "Verbindung zum Mailserver funktioniert." };
  } catch (error) {
    return { ok: false, message: describeMailError(error) };
  }
}

/** Sends one mail per recipient so addresses are never disclosed to each other. */
export async function sendBulk(mails: Mail[]) {
  let failed = 0;
  for (const mail of mails) {
    try {
      await sendMail(mail);
    } catch (error) {
      failed++;
      console.error(`[mail] Versand an ${mail.to} fehlgeschlagen`, error);
    }
  }
  return { sent: mails.length - failed, failed };
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function paragraphs(text: string) {
  return escapeHtml(text)
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" style="color:inherit">$1</a>')
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px">${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
}

export function renderHtml(text: string, brand?: MailBrand | null) {
  const color = brand && /^#[0-9a-f]{6}$/i.test(brand.color) ? brand.color : "#2e5a44";
  const header = brand
    ? `<tr><td style="background:${color};padding:18px 28px;color:#fff;font-size:18px;font-weight:600">${
        brand.logoUrl
          ? `<img src="${escapeHtml(brand.logoUrl)}" alt="" height="36" style="height:36px;vertical-align:middle;margin-right:12px;background:#fff;border-radius:4px;padding:2px">`
          : ""
      }${escapeHtml(brand.name)}</td></tr>`
    : "";
  const footer = `<tr><td style="padding:16px 28px;color:#6b756f;font-size:12px;border-top:1px solid #e3e7e2">${
    brand?.footer ? `${escapeHtml(brand.footer).replace(/\n/g, "<br>")}<br><br>` : ""
  }<span style="opacity:.7">powered by ${PLATFORM_NAME}</span></td></tr>`;
  return `<!doctype html><html><body style="margin:0;background:#f4f6f2;padding:24px 12px;font-family:system-ui,-apple-system,Segoe UI,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#fff;border-radius:8px;overflow:hidden;border:1px solid #e3e7e2">
${header}<tr><td style="padding:24px 28px;font-size:15px;line-height:1.55;color:#1d2621">${paragraphs(text)}</td></tr>${footer}</table></body></html>`;
}

/** Replaces {{vorname}}, {{nachname}}, {{verein}} … placeholders. */
export function fillPlaceholders(template: string, values: Record<string, string>) {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => values[key.toLowerCase()] ?? match);
}
