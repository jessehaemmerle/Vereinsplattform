import Link from "next/link";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { fromDateTimeInput, viennaYear } from "@/lib/format";
import { attendanceStats } from "@/lib/attendance";
import { EmptyState, PageHeader, Table, Td } from "@/components/ui/misc";

export const metadata = { title: "Anwesenheit" };

export default async function AttendanceStatsPage({ searchParams }: { searchParams: Promise<{ jahr?: string }> }) {
  const user = await staff("events:read", "EVENTS");
  const current = viennaYear();
  const parsed = Number((await searchParams).jahr);
  const year = Number.isInteger(parsed) && parsed > 2000 && parsed <= current ? parsed : current;
  // the year turns at midnight in Vienna, not in UTC (a New Year's Eve event must not slip into the next year)
  const start = fromDateTimeInput(`${year}-01-01T00:00`);
  const end = fromDateTimeInput(`${year + 1}-01-01T00:00`);
  const [events, members] = await Promise.all([
    db.event.findMany({
      where: { clubId: user.clubId, attendanceRecordedAt: { not: null }, startsAt: { gte: start, lt: end } },
      select: { id: true, responses: { select: { memberId: true, attended: true } } },
    }),
    db.member.findMany({ where: { clubId: user.clubId }, select: { id: true, firstName: true, lastName: true } }),
  ]);
  const rows = attendanceStats(members, events);

  return (
    <>
      <PageHeader
        title={`Anwesenheit ${year}`}
        description={`${events.length} Termine mit erfasster Anwesenheit. Grundlage zum Beispiel für Ehrungen.`}
        actions={
          <Link href="/events" className="text-muted text-sm hover:underline">
            Zurück zu den Terminen
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap gap-1 text-sm">
        {[current - 2, current - 1, current].map((y) => (
          <Link
            key={y}
            href={`/events/statistik?jahr=${y}`}
            className={`rounded-md px-3 py-1.5 ${y === year ? "bg-loden-soft text-loden font-medium" : "text-muted hover:text-ink"}`}
          >
            {y}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Noch keine Anwesenheit erfasst">Nach einem Termin unter Termine → Teilnahme abhaken, wer da war.</EmptyState>
      ) : (
        <Table head={["Mitglied", "Anwesend", "Quote"]}>
          {rows.map((r) => (
            <tr key={r.memberId}>
              <Td>
                <Link href={`/mitglieder/${r.memberId}`} className="font-medium hover:underline">
                  {r.name}
                </Link>
              </Td>
              <Td>
                {r.attended} von {r.events}
              </Td>
              <Td>
                <span className="flex items-center gap-3">
                  <span className="bg-paper h-2 w-28 overflow-hidden rounded-full" aria-hidden>
                    <span className="bg-loden block h-full" style={{ width: `${Math.round(r.rate * 100)}%` }} />
                  </span>
                  {Math.round(r.rate * 100)} %
                </span>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
