import { describe, expect, it } from "vitest";
import { canStartNextFeeYear, currentFeeYear, startedEarly } from "./fee-year";

const nov2026 = new Date("2026-11-30T12:00:00Z");
const jan2027 = new Date("2027-01-02T12:00:00Z");

describe("fee year", () => {
  it("follows the calendar year when never started by hand", () => {
    expect(currentFeeYear({ feeYear: null }, nov2026)).toBe(2026);
    expect(canStartNextFeeYear({ feeYear: null }, nov2026)).toBe(true);
    expect(startedEarly({ feeYear: null }, nov2026)).toBe(false);
  });

  it("can be started one year early, but not further", () => {
    const club = { feeYear: 2027 };
    expect(currentFeeYear(club, nov2026)).toBe(2027);
    expect(canStartNextFeeYear(club, nov2026)).toBe(false);
    expect(startedEarly(club, nov2026)).toBe(true);
  });

  it("catches up with the calendar: an old early start is just the current year", () => {
    expect(currentFeeYear({ feeYear: 2027 }, jan2027)).toBe(2027);
    expect(startedEarly({ feeYear: 2027 }, jan2027)).toBe(false);
    expect(currentFeeYear({ feeYear: 2025 }, jan2027)).toBe(2027);
  });

  it("uses Vienna time around new year", () => {
    expect(currentFeeYear({ feeYear: null }, new Date("2026-12-31T23:30:00Z"))).toBe(2027);
  });
});
