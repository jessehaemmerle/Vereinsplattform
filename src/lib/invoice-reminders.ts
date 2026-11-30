import "server-only";
import { db } from "@/lib/db";
import { activeLicense } from "@/lib/license";
import { logActivity } from "@/lib/activity";
import { viennaDay } from "@/lib/format";
import { platformIssuer, sendInvoiceMail, type Issuer } from "@/lib/invoices";

const DAY = 86_400_000;

/**
 * Whether an overdue invoice gets its next automatic reminder today: the n-th reminder is due
 * n × interval days after the due date, never sooner than one interval after the last (also manual) reminder.
 */
export function reminderDue(
  invoice: { dueDate: Date | null; reminderCount: number; remindedAt: Date | null },
  settings: { reminderAfterDays: number | null; reminderMax: number },
  today: Date,
) {
  const days = settings.reminderAfterDays;
  if (!days || !invoice.dueDate || invoice.reminderCount >= settings.reminderMax) return false;
  if (today.getTime() < invoice.dueDate.getTime() + days * (invoice.reminderCount + 1) * DAY) return false;
  if (invoice.remindedAt && today.getTime() - viennaDay(invoice.remindedAt).getTime() < days * DAY) return false;
  return true;
}

async function remindFor(issuer: Issuer, issuerClubId: string | null, settings: { reminderAfterDays: number | null; reminderMax: number }, today: Date) {
  const invoices = await db.invoice.findMany({
    where: {
      issuerClubId,
      kind: "INVOICE",
      status: "ISSUED",
      recipientEmail: { not: null },
      dueDate: { lt: today },
      reminderCount: { lt: settings.reminderMax },
    },
    include: { items: true },
  });
  let sent = 0;
  for (const invoice of invoices) {
    if (!reminderDue(invoice, settings, today)) continue;
    if (await sendInvoiceMail(issuer, invoice, { reminder: true }).catch(() => false)) {
      sent++;
      await logActivity({ clubId: issuerClubId, action: "invoice_auto_reminded", detail: invoice.number ?? undefined });
    }
  }
  return sent;
}

/** Sends due automatic payment reminders of all clubs (and the platform). Idempotent: safe to run as often as wanted. */
export async function sendInvoiceReminders(now = new Date()) {
  const today = viennaDay(now);
  let sent = 0;
  const clubs = await db.club.findMany({ where: { reminderAfterDays: { not: null }, modules: { has: "FINANZEN" } } });
  for (const club of clubs) {
    if (!(await activeLicense(club.id))) continue;
    sent += await remindFor({ kind: "club", club }, club.id, club, today);
  }
  const issuer = await platformIssuer();
  if (issuer.kind === "platform" && issuer.settings.reminderAfterDays) sent += await remindFor(issuer, null, issuer.settings, today);
  return sent;
}
