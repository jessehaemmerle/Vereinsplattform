import { viennaDateString, viennaYear } from "@/lib/format";

type FeeClub = { feeYear: number | null; createdAt: Date };

/**
 * The year membership fees are currently collected for. It does not follow the calendar: payments for the old
 * year may still come in after New Year, so the year stays until the board closes it by starting the next one.
 * A club that never did is in the year it was created.
 */
export function currentFeeYear(club: FeeClub) {
  return club.feeYear ?? viennaYear(club.createdAt);
}

/** Whether the next fee year can be started now: at most one year ahead of the calendar. */
export function canStartNextFeeYear(club: FeeClub, today = new Date()) {
  return currentFeeYear(club) <= viennaYear(today);
}

/** Whether the fee year is ahead of the calendar year. */
export function startedEarly(club: FeeClub, today = new Date()) {
  return currentFeeYear(club) > viennaYear(today);
}

/** Whether the calendar year has moved on while the old fee year is still running. */
export function feeYearBehind(club: FeeClub, today = new Date()) {
  return currentFeeYear(club) < viennaYear(today);
}

/** From this day of the new year on, the board is reminded that the old fee year is still running. */
const FEE_YEAR_REMINDER_FROM = "01-15";

/** Two weeks after New Year the old fee year should be closed: time for a reminder. */
export function feeYearOverdue(club: FeeClub, today = new Date()) {
  const day = viennaDateString(today);
  return feeYearBehind(club, today) && day >= `${day.slice(0, 4)}-${FEE_YEAR_REMINDER_FROM}`;
}

/** The earliest day a payment for this fee year can be dated: fees are sometimes paid ahead, but not years ahead (catches a mistyped year). */
export function earliestFeeDate(feeYear: number) {
  return new Date(Date.UTC(feeYear - 1, 0, 1));
}

/** Members who owe a fee at all: not left, fee above zero. */
export function feeDueWhere(clubId: string) {
  return { clubId, status: { not: "AUSGETRETEN" as const }, fee: { gt: 0 } };
}

/** Members whose fee for the year is still open (Prisma where-clause, used by lists, mails, the dashboard and the bank import). */
export function openFeeWhere(clubId: string, year: number) {
  return { ...feeDueWhere(clubId), OR: [{ feePaidYear: null }, { feePaidYear: { not: year } }] };
}
