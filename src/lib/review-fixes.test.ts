import { debitLines, type Collected, type StatementEntry } from "./bank-statement";
import { describe, expect, it, vi } from "vitest";
import { parseAmount, safePath, zf } from "./form";
import { neutralize, csvResponse } from "./csv";
import { openFeeWhere } from "./fee-year";
import { yearRange } from "./format";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

describe("parseAmount", () => {
  it("reads Austrian amounts, with the dot as thousands separator", () => {
    expect(parseAmount("1.500")).toBe(1500);
    expect(parseAmount("1.500,00")).toBe(1500);
    expect(parseAmount("12.345.678,90")).toBe(12345678.9);
    expect(parseAmount("12,50")).toBe(12.5);
    expect(parseAmount("12.50")).toBe(12.5);
    expect(parseAmount(" € 40 ")).toBe(40);
    expect(parseAmount("-250,5")).toBe(-250.5);
  });

  it("rejects what is not a clean amount instead of guessing", () => {
    for (const bad of ["", "abc", "1,2,3", "1.5.0", "12,345", "1e3", "12,"]) expect(parseAmount(bad)).toBeNaN();
  });

  it("is what the money fields of forms use", () => {
    expect(zf.money("Betrag").parse("1.500")).toBe(1500);
    expect(zf.money("Betrag").safeParse("1.500,123").success).toBe(false);
    expect(zf.optMoney("Kosten").parse("")).toBeNull();
    expect(zf.optMoney("Kosten").parse("2.000,50")).toBe(2000.5);
  });
});

describe("safePath", () => {
  it("keeps paths of this site and falls back for anything a browser could read as another host", () => {
    expect(safePath("/mitglieder?status=offen", "/x")).toBe("/mitglieder?status=offen");
    for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "", null, undefined, "/a b"])
      expect(safePath(bad, "/x")).toBe("/x");
  });
});

describe("CSV export", () => {
  it("neutralises formulas in every cell, but leaves plain numbers alone", async () => {
    expect(neutralize('=HYPERLINK("https://evil.example")')).toBe(`'=HYPERLINK("https://evil.example")`);
    expect(neutralize("-12,50")).toBe("-12,50");
    expect(neutralize("+43 664 1234567")).toBe("+43 664 1234567");
    expect(neutralize("-1.500,00")).toBe("-1.500,00");
    expect(neutralize("+43 664 cmd|' /C calc'!A0")).toMatch(/^'/);
    expect(neutralize("-Anton")).toBe("'-Anton");
    const body = await csvResponse("x.csv", [["Name"], ["=1+1"], ["@SUM(A1)"], ["Anna"], [null], [42]]).text();
    expect(body).toContain("'=1+1");
    expect(body).toContain("'@SUM(A1)");
    expect(body).toContain("Anna");
    expect(body).not.toMatch(/^=1\+1/m);
  });
});

describe("rate-limit buckets", async () => {
  const { ipBucket } = await import("./client-ip");
  it("counts an IPv6 household as one caller and leaves IPv4 as it is", () => {
    expect(ipBucket("203.0.113.7")).toBe("203.0.113.7");
    expect(ipBucket("2001:db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:db8:1:2::1")).toBe("2001:db8:1:2::/64");
    expect(ipBucket("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(ipBucket("::ffff:203.0.113.7")).toBe("::ffff:203.0.113.7");
    expect(ipBucket("local")).toBe("local");
  });
});

describe("shared query helpers", () => {
  it("describe members with an open fee the same way everywhere", () => {
    expect(openFeeWhere("c1", 2026)).toEqual({
      clubId: "c1",
      status: { not: "AUSGETRETEN" },
      fee: { gt: 0 },
      OR: [{ feePaidYear: null }, { feePaidYear: { not: 2026 } }],
    });
  });

  it("cover exactly one calendar year", () => {
    expect(yearRange(2026)).toEqual({ gte: new Date("2026-01-01T00:00:00Z"), lt: new Date("2027-01-01T00:00:00Z") });
  });
});

describe("activity labels", () => {
  it("has a label for every action the code logs", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const { ACTIVITY_LABELS } = await import("./activity-labels");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.tsx?$/.test(name) && !name.includes(".test.")) files.push(full);
      }
    };
    walk("src");
    const logged = new Set<string>();
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      if (!source.includes("logActivity")) continue;
      for (const call of source.matchAll(/logActivity\(\{[^}]*\}/g)) {
        for (const m of call[0].matchAll(/"([a-z]+(?:_[a-z]+)+|login)"/g)) logged.add(m[1]);
      }
    }
    expect(logged.size).toBeGreaterThan(50);
    expect([...logged].filter((action) => !(action in ACTIVITY_LABELS))).toEqual([]);
  });
});

describe("login rate limit", async () => {
  const { isLimited, rateLimit, releaseRateLimit } = await import("./rate-limit");
  it("counts an attempt up front and takes it back on success", () => {
    const key = `release:${Math.random()}`;
    expect(rateLimit(key, 2)).toBe(true);
    expect(rateLimit(key, 2)).toBe(true);
    expect(isLimited(key, 2)).toBe(true);
    expect(rateLimit(key, 2)).toBe(false); // a burst of parallel requests is stopped before any password is checked
    releaseRateLimit(key);
    releaseRateLimit(key);
    expect(isLimited(key, 2)).toBe(false);
    releaseRateLimit(`unknown:${Math.random()}`); // no bucket: nothing to do
  });
});

describe("fee year of an imported payment", async () => {
  const { pickFeeYear } = await import("./bank-statement");
  const none = new Set<number>();
  it("books the current year unless an earlier one is certainly owed", () => {
    // first season, the fee for 2026 is paid in December 2025: it is the 2026 fee
    expect(pickFeeYear({ paymentYear: 2025, current: 2026, feePaidYear: null, openInvoiceYear: null, booked: none })).toBe(2026);
    // paid up to 2024, December 2025 transfer imported after the new year started: last year's fee
    expect(pickFeeYear({ paymentYear: 2025, current: 2026, feePaidYear: 2024, openInvoiceYear: null, booked: none })).toBe(2025);
    // 2025 already paid: the same transfer is the new fee
    expect(pickFeeYear({ paymentYear: 2025, current: 2026, feePaidYear: 2025, openInvoiceYear: null, booked: new Set([2025]) })).toBe(2026);
    // an open fee invoice says which year is owed
    expect(pickFeeYear({ paymentYear: 2025, current: 2026, feePaidYear: null, openInvoiceYear: 2025, booked: none })).toBe(2025);
    // everything paid: nothing left to settle
    expect(pickFeeYear({ paymentYear: 2026, current: 2026, feePaidYear: 2026, openInvoiceYear: null, booked: new Set([2026]) })).toBeNull();
    // a payment dated after the current fee year still counts for the current one
    expect(pickFeeYear({ paymentYear: 2027, current: 2026, feePaidYear: 2025, openInvoiceYear: null, booked: none })).toBe(2026);
  });
});

describe("cancellation amounts", async () => {
  const { computeTotals, roundCents } = await import("./invoice-calc");
  it("are exactly the negated amounts of the original, also at half cents", () => {
    expect(roundCents(-18.5)).toBe(-19);
    expect(roundCents(18.5)).toBe(19);
    for (const [quantity, unitCents, taxRate] of [
      [1.5, 1235, 20],
      [1, 125, 10],
      [2.5, 333, 13],
      [3, 4999, 20],
    ]) {
      const original = computeTotals([{ quantity, unitCents, taxRate }], "STEUERPFLICHTIG");
      const storno = computeTotals([{ quantity, unitCents: -unitCents, taxRate }], "STEUERPFLICHTIG");
      expect(storno.netCents).toBe(-original.netCents);
      expect(storno.taxCents).toBe(-original.taxCents);
      expect(storno.grossCents).toBe(-original.grossCents);
    }
  });
});

describe("debitLines", () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const item: Collected = { itemId: "i1", iban: "AT61 1904 3002 3457 3201", amountCents: 4000, date: day("2026-03-10"), refs: ["DD-20260310-1", "MV-0007"] };
  const line = (date: string, amountCents: number, extra: Partial<StatementEntry> = {}): StatementEntry => ({
    bookingDate: day(date),
    amountCents,
    name: "Thomas Berger",
    iban: "AT611904300234573201",
    text: "Mitgliedsbeitrag 2026",
    ...extra,
  });

  it("recognises the collection, its return, and leaves a later transfer alone", () => {
    const found = debitLines([line("2026-03-10", 4000), line("2026-03-13", -4000), line("2026-03-22", 4000)], [item]);
    expect(found.map((f) => f?.itemId ?? null)).toEqual(["i1", "i1", null]);
  });
  it("explains one credit per collection: a second payment in the same days is the member's own", () => {
    const found = debitLines([line("2026-03-10", 4000), line("2026-03-12", 4000)], [item]);
    expect(found.map((f) => f?.itemId ?? null)).toEqual(["i1", null]);
  });
  it("takes a return up to eight weeks later, not one after that", () => {
    expect(debitLines([line("2026-05-04", -4000)], [item])[0]?.itemId).toBe("i1");
    expect(debitLines([line("2026-06-01", -4000)], [item])[0]).toBeNull();
  });
  it("needs the exact amount and the account, unless the line names the collection", () => {
    expect(debitLines([line("2026-03-10", 3900)], [item])[0]).toBeNull();
    expect(debitLines([line("2026-03-10", 4000, { iban: "AT021100000012345678" })], [item])[0]).toBeNull();
    expect(debitLines([line("2026-04-20", 4000, { iban: null, text: "SEPA-Lastschrift DD-20260310-1" })], [item])[0]?.itemId).toBe("i1");
  });
});
