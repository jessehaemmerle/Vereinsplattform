import { viennaYear } from "@/lib/format";

/**
 * The year membership fees are currently collected for. It follows the calendar year by itself;
 * a club can start the next fee year early ("Beitragsjahr beginnen"), at most one year ahead.
 */
export function currentFeeYear(club: { feeYear: number | null }, today = new Date()) {
  return Math.max(club.feeYear ?? 0, viennaYear(today));
}

/** Whether the next fee year can be started now (only one year ahead of the calendar). */
export function canStartNextFeeYear(club: { feeYear: number | null }, today = new Date()) {
  return currentFeeYear(club, today) === viennaYear(today);
}

/** Whether the fee year was started early and can be set back to the calendar year. */
export function startedEarly(club: { feeYear: number | null }, today = new Date()) {
  return currentFeeYear(club, today) > viennaYear(today);
}
