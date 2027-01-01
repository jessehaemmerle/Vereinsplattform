export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { ensureDefaultAdmin } = await import("@/lib/bootstrap");
  try {
    await ensureDefaultAdmin();
  } catch (error) {
    console.error("[bootstrap] Standard-Admin konnte nicht angelegt werden", error);
  }

  // License expiry reminders: shortly after start, then every 6 hours (idempotent, so restarts are harmless).
  if (process.env.LICENSE_REMINDERS !== "off") {
    const { sendLicenseReminders } = await import("@/lib/reminders");
    const run = () =>
      sendLicenseReminders()
        .then((n) => n && console.info(`[reminders] ${n} Lizenz-Erinnerungen versendet`))
        .catch((e) => console.error("[reminders] fehlgeschlagen", e));
    setTimeout(run, 60_000).unref();
    setInterval(run, 6 * 3_600_000).unref();
  }

  // Automatic payment reminders for overdue invoices (clubs that switched them on): same rhythm.
  if (process.env.INVOICE_REMINDERS !== "off") {
    const { sendInvoiceReminders } = await import("@/lib/invoice-reminders");
    const run = () =>
      sendInvoiceReminders()
        .then((n) => n && console.info(`[reminders] ${n} Zahlungserinnerungen versendet`))
        .catch((e) => console.error("[reminders] Zahlungserinnerungen fehlgeschlagen", e));
    setTimeout(run, 90_000).unref();
    setInterval(run, 6 * 3_600_000).unref();
  }

  // The old fee year still running two weeks into the new calendar year: one mail per club and year.
  if (process.env.FEE_YEAR_REMINDERS !== "off") {
    const { sendFeeYearReminders } = await import("@/lib/fee-year-reminder");
    const run = () =>
      sendFeeYearReminders()
        .then((n) => n && console.info(`[reminders] ${n} Erinnerungen an das Beitragsjahr versendet`))
        .catch((e) => console.error("[reminders] Beitragsjahr-Erinnerungen fehlgeschlagen", e));
    setTimeout(run, 100_000).unref();
    setInterval(run, 6 * 3_600_000).unref();
  }

  // Birthday greetings of clubs that switched them on: hourly, sent from the morning on, once per member and year.
  if (process.env.BIRTHDAY_MAILS !== "off") {
    const { sendBirthdayMails } = await import("@/lib/birthday-mails");
    const run = () =>
      sendBirthdayMails()
        .then((n) => n && console.info(`[reminders] ${n} Geburtstagsgrüße versendet`))
        .catch((e) => console.error("[reminders] Geburtstagsgrüße fehlgeschlagen", e));
    setTimeout(run, 110_000).unref();
    setInterval(run, 3_600_000).unref();
  }

  // Day-before reminders for helper shifts: hourly, so a shift starting tomorrow evening is not reminded at dawn today.
  if (process.env.SHIFT_REMINDERS !== "off") {
    const { sendShiftReminders } = await import("@/lib/shifts");
    const run = () =>
      sendShiftReminders()
        .then((n) => n && console.info(`[reminders] ${n} Dienst-Erinnerungen versendet`))
        .catch((e) => console.error("[reminders] Dienst-Erinnerungen fehlgeschlagen", e));
    setTimeout(run, 120_000).unref();
    setInterval(run, 3_600_000).unref();
  }

  // Mailings cut off by a restart: waiting mails go out, mails caught in the middle are marked as failed.
  {
    const { resumeMailings } = await import("@/lib/mailing");
    const run = () =>
      resumeMailings()
        .then((n) => n && console.info(`[mail] ${n} E-Mails aus unterbrochenen Versänden aufgearbeitet`))
        .catch((e) => console.error("[mail] Aufarbeiten fehlgeschlagen", e));
    setTimeout(run, 30_000).unref();
    setInterval(run, 5 * 60_000).unref();
  }

  // Mails that did not arrive: one summary per mailing to whoever sent it, once the reports have settled.
  if (process.env.DELIVERY_REPORTS !== "off") {
    const { sendFailureReports } = await import("@/lib/delivery-reports");
    const run = () =>
      sendFailureReports()
        .then((n) => n && console.info(`[mail] ${n} Zustellberichte an Absender versendet`))
        .catch((e) => console.error("[mail] Zustellberichte fehlgeschlagen", e));
    setTimeout(run, 150_000).unref();
    setInterval(run, 5 * 60_000).unref();
  }

  // Expired sessions and used-up links: once a day.
  {
    const { cleanupExpired } = await import("@/lib/cleanup");
    const run = () =>
      cleanupExpired()
        .then((n) => n && console.info(`[cleanup] ${n} abgelaufene Sitzungen und Links entfernt`))
        .catch((e) => console.error("[cleanup] fehlgeschlagen", e));
    setTimeout(run, 180_000).unref();
    setInterval(run, 24 * 3_600_000).unref();
  }

  // Missing or failed backups: e-mail to the platform admins (at most once a day).
  if (process.env.BACKUP_STATUS_FILE) {
    const { checkBackups } = await import("@/lib/backup-status");
    const run = () => checkBackups().catch((e) => console.error("[backup] Prüfung fehlgeschlagen", e));
    setTimeout(run, 150_000).unref();
    setInterval(run, 3 * 3_600_000).unref();
  }
}
