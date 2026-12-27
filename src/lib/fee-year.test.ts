import { describe, expect, it } from "vitest";
import { canStartNextFeeYear, currentFeeYear, earliestFeeDate, feeYearBehind, feeYearOverdue, startedEarly } from "./fee-year";

const at = (iso: string) => new Date(iso);
const club = (feeYear: number | null, createdAt = "2026-03-10T09:00:00Z") => ({ feeYear, createdAt: at(createdAt) });

describe("fee year", () => {
  it("does not change by itself at New Year", () => {
    const c = club(2026);
    // the year is what is stored; no date goes into it
    expect(currentFeeYear(c)).toBe(2026);
    expect(feeYearBehind(c, at("2026-12-31T12:00:00Z"))).toBe(false);
    expect(feeYearBehind(c, at("2027-01-01T12:00:00Z"))).toBe(true);
  });

  it("is the year of its creation for a club that never started one", () => {
    expect(currentFeeYear(club(null))).toBe(2026);
    // Vienna time: created half an hour after midnight on New Year's Day there
    expect(currentFeeYear(club(null, "2026-12-31T23:30:00Z"))).toBe(2027);
  });

  it("can be started for the next calendar year at most", () => {
    const nov2026 = at("2026-11-30T12:00:00Z");
    expect(canStartNextFeeYear(club(2026), nov2026)).toBe(true);
    expect(startedEarly(club(2026), nov2026)).toBe(false);
    expect(canStartNextFeeYear(club(2027), nov2026)).toBe(false);
    expect(startedEarly(club(2027), nov2026)).toBe(true);
    // a club that fell behind catches up one year at a time
    expect(canStartNextFeeYear(club(2024), nov2026)).toBe(true);
  });

  it("is overdue two weeks after New Year, not before, and not once the year was started", () => {
    const c = club(2026);
    expect(feeYearOverdue(c, at("2026-12-31T12:00:00Z"))).toBe(false);
    expect(feeYearOverdue(c, at("2027-01-01T12:00:00Z"))).toBe(false);
    expect(feeYearOverdue(c, at("2027-01-14T22:00:00Z"))).toBe(false);
    // 14 January, 23:30 UTC is already the 15th in Vienna
    expect(feeYearOverdue(c, at("2027-01-14T23:30:00Z"))).toBe(true);
    expect(feeYearOverdue(c, at("2027-08-01T12:00:00Z"))).toBe(true);
    expect(feeYearOverdue(club(2027), at("2027-01-20T12:00:00Z"))).toBe(false);
  });

  it("accepts payment dates from the year before the fee year on", () => {
    expect(earliestFeeDate(2027).toISOString()).toBe("2026-01-01T00:00:00.000Z");
  });
});
