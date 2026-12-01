import { describe, expect, it, vi } from "vitest";
import { anniversary, jubileeLabel, jubileesInYear, upcomingJubilees } from "./jubilees";
import { can, STAFF_ROLES } from "./permissions";
import { hasFeature } from "./features";

vi.mock("server-only", () => ({}));

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const person = (id: string, birthday: string | null, joinedAt: string | null) => ({
  id,
  firstName: id,
  lastName: id,
  birthday: birthday ? d(birthday) : null,
  joinedAt: joinedAt ? d(joinedAt) : null,
});

describe("jubilees", () => {
  const members = [person("a", "1976-03-14", "2001-05-01"), person("b", "1990-07-01", "2020-01-01"), person("c", "1926-02-28", null), person("d", null, "1976-09-30")];

  it("finds round birthdays and membership jubilees of a year, in date order", () => {
    const list = jubileesInYear(members, 2026);
    expect(list.map((j) => `${j.member.id} ${jubileeLabel(j)}`)).toEqual(["c 100. Geburtstag", "a 50. Geburtstag", "a 25 Jahre Mitglied", "d 50 Jahre Mitglied"]);
  });

  it("puts 29 February on 28 February in other years", () => {
    expect(anniversary(d("1928-02-29"), 2026).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(anniversary(d("1928-02-29"), 2028).toISOString().slice(0, 10)).toBe("2028-02-29");
  });

  it("looks across the turn of the year", () => {
    const soon = upcomingJubilees([person("e", "1977-01-10", null)], d("2026-12-20"), 30);
    expect(soon.map((j) => jubileeLabel(j))).toEqual(["50. Geburtstag"]);
    expect(soon[0].date.toISOString().slice(0, 10)).toBe("2027-01-10");
  });
});

describe("auditor role", () => {
  it("lets auditors read the books and audit, but change nothing else", () => {
    expect(can("RECHNUNGSPRUEFER", "finance:read")).toBe(true);
    expect(can("RECHNUNGSPRUEFER", "audit:write")).toBe(true);
    expect(can("RECHNUNGSPRUEFER", "finance:write")).toBe(false);
    expect(can("RECHNUNGSPRUEFER", "members:write")).toBe(false);
    expect(can("RECHNUNGSPRUEFER", "events:read")).toBe(false);
  });

  it("keeps the board (even the club admin) out of the audit", () => {
    for (const role of ["ADMIN", "KASSIER", "SCHRIFTFUEHRER", "VORSTAND"] as const) expect(can(role, "audit:write")).toBe(false);
    expect(STAFF_ROLES).toContain("RECHNUNGSPRUEFER");
  });
});

describe("club features", () => {
  it("are off unless the club switched them on", () => {
    expect(hasFeature({ features: [] }, "GRUPPEN")).toBe(false);
    expect(hasFeature({ features: ["GRUPPEN"] }, "GRUPPEN")).toBe(true);
    expect(hasFeature(null, "BEITRITT")).toBe(false);
  });
});

describe("shift reminders", async () => {
  const { reminderDue, shiftTime } = await import("./shifts");
  // 14 March 2026, Vienna is UTC+1
  const at = (iso: string) => new Date(iso);

  it("goes out from 17:00 on the day before", () => {
    const shift = at("2026-03-15T09:00:00Z"); // Sunday 10:00 in Vienna
    expect(reminderDue(shift, at("2026-03-14T15:30:00Z"))).toBe(false); // 16:30
    expect(reminderDue(shift, at("2026-03-14T16:05:00Z"))).toBe(true); // 17:05
  });

  it("goes out right away when the shift is close, but not in the middle of the night", () => {
    expect(reminderDue(at("2026-03-14T20:00:00Z"), at("2026-03-14T10:00:00Z"))).toBe(true); // 10 hours ahead
    expect(reminderDue(at("2026-03-14T14:00:00Z"), at("2026-03-14T01:00:00Z"))).toBe(false); // 02:00 local, 13 hours ahead
    expect(reminderDue(at("2026-03-14T04:30:00Z"), at("2026-03-14T02:00:00Z"))).toBe(true); // starts in 2.5 hours
  });

  it("never for shifts that started or are more than a day and a bit away", () => {
    expect(reminderDue(at("2026-03-14T08:00:00Z"), at("2026-03-14T09:00:00Z"))).toBe(false);
    expect(reminderDue(at("2026-03-16T18:00:00Z"), at("2026-03-14T17:00:00Z"))).toBe(false);
  });

  it("formats the time in Vienna time", () => {
    expect(shiftTime({ startsAt: at("2026-03-15T09:00:00Z"), endsAt: at("2026-03-15T13:00:00Z") })).toBe("So., 15.03., 10:00–14:00 Uhr");
  });
});

describe("push endpoints", async () => {
  const { isPushEndpoint } = await import("./push");

  it("accepts the browsers' push services only", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(true);
    expect(isPushEndpoint("https://web.push.apple.com/QGx")).toBe(true);
    expect(isPushEndpoint("https://wns2-db5p.notify.windows.com/w/?token=x")).toBe(true);
  });

  it("refuses internal or look-alike addresses (no SSRF through a subscription)", () => {
    expect(isPushEndpoint("http://fcm.googleapis.com/fcm/send/abc")).toBe(false);
    expect(isPushEndpoint("https://db:5432/")).toBe(false);
    expect(isPushEndpoint("https://169.254.169.254/latest")).toBe(false);
    expect(isPushEndpoint("https://evilgoogleapis.com/x")).toBe(false);
    expect(isPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
    expect(isPushEndpoint("not a url")).toBe(false);
  });
});

describe("backup health", async () => {
  const { backupHealth } = await import("./backup-status");
  const now = at("2026-12-02T08:00:00Z");
  function at(iso: string) {
    return new Date(iso);
  }
  const status = (over: object) => ({
    ok: true,
    finishedAt: "2026-12-02T02:01:00Z",
    lastSuccessAt: "2026-12-02T02:01:00Z",
    name: "x",
    message: "",
    dbBytes: 1,
    uploadsBytes: 1,
    clubs: 1,
    members: 1,
    offsite: "ok" as const,
    ...over,
  });

  it("is fine after last night's backup", () => {
    expect(backupHealth(status({}), true, now).state).toBe("ok");
    expect(backupHealth(status({ offsite: "off" }), true, now).message).toMatch(/zweiten Ort/);
  });

  it("raises the alarm when a backup failed, is overdue or missing", () => {
    expect(backupHealth(status({ ok: false, message: "pg_dump fehlgeschlagen" }), true, now)).toMatchObject({ state: "failed" });
    expect(backupHealth(status({ lastSuccessAt: "2026-11-30T02:00:00Z" }), true, now).state).toBe("stale");
    expect(backupHealth(null, true, now).state).toBe("missing");
    expect(backupHealth(null, false, now).state).toBe("unconfigured");
  });
});
