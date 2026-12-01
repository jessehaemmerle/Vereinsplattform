import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/format";
import { RSVP_LABELS } from "@/lib/attendance";
import { Button } from "@/components/ui/button";
import { Badge, PageHeader, Panel } from "@/components/ui/misc";
import { saveAttendance } from "../../actions";

export const metadata = { title: "Teilnahme" };

const TONES = { YES: "ok", NO: "danger", MAYBE: "warn" } as const;

export default async function AttendancePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await staff("events:read", "EVENTS");
  const { id } = await params;
  const event = await db.event.findFirst({ where: { id, clubId: user.clubId }, include: { responses: true } });
  if (!event) notFound();
  const forGroup = event.groupId && user.club.features.includes("GRUPPEN") ? { groups: { some: { groupId: event.groupId } } } : {};
  const members = await db.member.findMany({
    where: { clubId: user.clubId, OR: [{ status: { not: "AUSGETRETEN" }, ...forGroup }, { id: { in: event.responses.map((r) => r.memberId) } }] },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: { id: true, firstName: true, lastName: true, status: true },
  });
  const byMember = new Map(event.responses.map((r) => [r.memberId, r]));
  const count = (s: "YES" | "NO" | "MAYBE") => event.responses.filter((r) => r.status === s).length;
  const open = members.filter((m) => m.status !== "AUSGETRETEN" && !byMember.get(m.id)?.status).length;
  const canWrite = can(user.role, "events:write");
  const started = event.startsAt <= new Date();

  return (
    <>
      <PageHeader
        title={`Teilnahme: ${event.title}`}
        description={`${formatDateTime(event.startsAt)}${event.location ? `, ${event.location}` : ""}`}
        actions={
          <Link href="/events" className="text-muted text-sm hover:underline">
            Zurück zu den Terminen
          </Link>
        }
      />
      {event.rsvp && (
        <div className="mb-6 flex flex-wrap gap-2 text-sm" data-testid="rsvp-summary">
          <Badge tone="ok">{count("YES")} zugesagt</Badge>
          <Badge tone="warn">{count("MAYBE")} vielleicht</Badge>
          <Badge tone="danger">{count("NO")} abgesagt</Badge>
          <Badge>{open} ohne Antwort</Badge>
        </div>
      )}
      <Panel title={event.attendanceRecordedAt ? `Anwesenheit (erfasst am ${formatDateTime(event.attendanceRecordedAt)})` : "Anwesenheit"}>
        {!started && !event.attendanceRecordedAt && (
          <p className="text-muted mb-4 text-sm">Die Anwesenheit erfasst du nach dem Termin. Vorausgewählt sind alle, die zugesagt haben.</p>
        )}
        <form action={saveAttendance.bind(null, event.id)}>
          <ul className="divide-line divide-y">
            {members.map((m) => {
              const r = byMember.get(m.id);
              const checked = r?.attended ?? r?.status === "YES";
              return (
                <li key={m.id} className="flex items-center gap-3 py-2">
                  <input type="hidden" name="listed" value={m.id} />
                  <input
                    id={`p-${m.id}`}
                    type="checkbox"
                    name="present"
                    value={m.id}
                    defaultChecked={checked}
                    disabled={!canWrite}
                    className="size-4 accent-[var(--loden)]"
                  />
                  <label htmlFor={`p-${m.id}`} className="flex-1">
                    {m.lastName} {m.firstName}
                    {r?.comment && <span className="text-muted block text-sm">„{r.comment}“</span>}
                  </label>
                  {r?.status && <Badge tone={TONES[r.status]}>{RSVP_LABELS[r.status]}</Badge>}
                </li>
              );
            })}
          </ul>
          {canWrite && (
            <div className="mt-4">
              <Button type="submit">Anwesenheit speichern</Button>
            </div>
          )}
        </form>
      </Panel>
    </>
  );
}
