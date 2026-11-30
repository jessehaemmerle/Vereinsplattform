import { describe, expect, it, vi } from "vitest";
import { attendanceStats } from "./attendance";
import { agendaItems, daysUntil, invitationText, inviteBy } from "./meetings";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ db: {} }));
const { reminderDue } = await import("./invoice-reminders");
const { wrapText } = await import("./pdf");

describe("attendance", () => {
  it("counts only events where the member was listed, sorted by attendance", () => {
    const members = [
      { id: "a", firstName: "Anna", lastName: "Gruber" },
      { id: "b", firstName: "Bernd", lastName: "Auer" },
      { id: "c", firstName: "Clara", lastName: "Neu" },
    ];
    const events = [
      {
        id: "e1",
        responses: [
          { memberId: "a", attended: true },
          { memberId: "b", attended: false },
        ],
      },
      {
        id: "e2",
        responses: [
          { memberId: "a", attended: true },
          { memberId: "b", attended: true },
          { memberId: "c", attended: null },
        ],
      },
    ];
    const rows = attendanceStats(members, events);
    expect(rows.map((r) => [r.memberId, r.attended, r.events])).toEqual([
      ["a", 2, 2],
      ["b", 1, 2],
    ]);
    expect(rows[1].rate).toBe(0.5);
  });
});

describe("meetings", () => {
  it("counts days in Vienna time and computes the invitation deadline", () => {
    const now = new Date("2026-11-30T23:30:00Z"); // already 1 December in Vienna (CET)
    expect(daysUntil(new Date("2026-12-15T18:00:00Z"), now)).toBe(14);
    expect(inviteBy(new Date("2026-12-15T18:00:00Z"), 14).toISOString().slice(0, 10)).toBe("2026-12-01");
  });

  it("numbers agenda items and puts them into the invitation", () => {
    expect(agendaItems("1. Begrüßung\n\n- Berichte\n  Allfälliges ")).toEqual(["Begrüßung", "Berichte", "Allfälliges"]);
    const text = invitationText({
      club: "MV",
      title: "Generalversammlung 2026",
      when: "15.12.2026, 19:00 Uhr",
      location: "Saal",
      agenda: "Begrüßung\nBerichte",
    });
    expect(text).toContain("1. Begrüßung\n2. Berichte");
    expect(text).toContain("Wo: Saal");
    expect(text).toContain("{{vorname}}");
  });
});

describe("automatic payment reminders", () => {
  const settings = { reminderAfterDays: 14, reminderMax: 2 };
  const due = new Date("2026-11-01T00:00:00Z");
  const day = (s: string) => new Date(`${s}T00:00:00Z`);

  it("sends the n-th reminder n intervals after the due date", () => {
    const inv = { dueDate: due, reminderCount: 0, remindedAt: null };
    expect(reminderDue(inv, settings, day("2026-11-14"))).toBe(false);
    expect(reminderDue(inv, settings, day("2026-11-15"))).toBe(true);
    expect(reminderDue({ ...inv, reminderCount: 1, remindedAt: day("2026-11-15") }, settings, day("2026-11-28"))).toBe(false);
    expect(reminderDue({ ...inv, reminderCount: 1, remindedAt: day("2026-11-15") }, settings, day("2026-11-29"))).toBe(true);
  });

  it("respects the maximum, a recent manual reminder and the switch", () => {
    expect(reminderDue({ dueDate: due, reminderCount: 2, remindedAt: null }, settings, day("2027-01-01"))).toBe(false);
    expect(reminderDue({ dueDate: due, reminderCount: 0, remindedAt: day("2026-11-20") }, settings, day("2026-11-25"))).toBe(false);
    expect(reminderDue({ dueDate: due, reminderCount: 0, remindedAt: null }, { reminderAfterDays: null, reminderMax: 2 }, day("2027-01-01"))).toBe(false);
  });
});

describe("pdf text wrapping", () => {
  it("wraps by width and keeps empty lines", () => {
    const measure = (t: string) => t.length;
    expect(wrapText("eins zwei drei vier\n\nfünf", 10, measure)).toEqual(["eins zwei", "drei vier", "", "fünf"]);
    expect(wrapText("abcdefghijkl", 5, measure)).toEqual(["abcde", "fghij", "kl"]);
  });
});
