/** Attendance per member over the events with recorded attendance. */
export type AttendanceRow = { memberId: string; name: string; attended: number; events: number; rate: number };

export function attendanceStats(
  members: { id: string; firstName: string; lastName: string }[],
  events: { id: string; responses: { memberId: string; attended: boolean | null }[] }[],
): AttendanceRow[] {
  return members
    .map((m) => {
      let attended = 0;
      let counted = 0;
      for (const e of events) {
        const r = e.responses.find((x) => x.memberId === m.id);
        // a member listed when the attendance was taken counts; one added later does not
        if (r?.attended == null) continue;
        counted++;
        if (r.attended) attended++;
      }
      return { memberId: m.id, name: `${m.lastName} ${m.firstName}`, attended, events: counted, rate: counted ? attended / counted : 0 };
    })
    .filter((r) => r.events > 0)
    .sort((a, b) => b.attended - a.attended || b.rate - a.rate || a.name.localeCompare(b.name, "de"));
}

export const RSVP_LABELS = { YES: "zugesagt", NO: "abgesagt", MAYBE: "vielleicht" } as const;
