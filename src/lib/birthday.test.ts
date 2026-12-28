import { describe, expect, it } from "vitest";
import { birthdayKeys, isBirthday, viennaHour } from "./birthday";

const born = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("birthday mails", () => {
  it("knows a birthday by day and month, whatever the year", () => {
    expect(isBirthday(born("1984-03-14"), "2027-03-14")).toBe(true);
    expect(isBirthday(born("1984-03-14"), "2027-03-13")).toBe(false);
    expect(isBirthday(born("1984-03-14"), "2027-04-14")).toBe(false);
  });

  it("celebrates 29 February on the 28th in years without one, and on the 29th in leap years", () => {
    expect(isBirthday(born("1996-02-29"), "2027-02-28")).toBe(true);
    expect(isBirthday(born("1996-02-29"), "2028-02-28")).toBe(false);
    expect(isBirthday(born("1996-02-29"), "2028-02-29")).toBe(true);
    expect(birthdayKeys("2027-02-28")).toEqual(["02-28", "02-29"]);
    expect(birthdayKeys("2028-02-28")).toEqual(["02-28"]);
    expect(birthdayKeys("2028-02-29")).toEqual(["02-29"]);
    expect(birthdayKeys("2027-07-01")).toEqual(["07-01"]);
  });

  it("agrees between the two ways of asking", () => {
    for (const today of ["2027-02-28", "2028-02-28", "2028-02-29", "2027-12-31", "2027-01-01"]) {
      for (const birthday of ["1990-02-28", "1996-02-29", "1990-12-31", "1990-01-01", "1990-03-01"]) {
        expect(birthdayKeys(today).includes(birthday.slice(5)), `${birthday} on ${today}`).toBe(isBirthday(born(birthday), today));
      }
    }
  });

  it("reads the hour in Vienna, summer and winter", () => {
    expect(viennaHour(new Date("2027-01-10T05:30:00Z"))).toBe(6);
    expect(viennaHour(new Date("2027-07-10T05:30:00Z"))).toBe(7);
    expect(viennaHour(new Date("2027-07-10T22:30:00Z"))).toBe(0);
  });
});
