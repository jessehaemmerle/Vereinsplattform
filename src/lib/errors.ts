/**
 * An error whose message is meant for the person using the app and is shown as it is:
 * license limits, upload rules, invoice and booking rules. Everything else is a bug and gets a generic message.
 */
export class UserError extends Error {
  name = "UserError";
}

/** Raised when the club license blocks an action. */
export class LicenseError extends UserError {
  name = "LicenseError";
}

/** A rule of invoicing or bookkeeping was not met (e.g. the audited year is closed). */
export class InvoiceError extends UserError {
  name = "InvoiceError";
}

/** A file was refused (too large, wrong type). */
export class UploadError extends UserError {
  name = "UploadError";
}
