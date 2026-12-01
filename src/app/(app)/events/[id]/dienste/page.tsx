import Link from "next/link";
import { notFound } from "next/navigation";
import { X } from "lucide-react";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDateTime, toDateTimeInput } from "@/lib/format";
import { shiftTime } from "@/lib/shifts";
import { Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/confirm-form";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { addShift, assignShift, deleteShift, removeSignup } from "../../shift-actions";
import { ShiftForm } from "./shift-form";

export const metadata = { title: "Dienstplan" };

export default async function ShiftPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await staff("events:read", "EVENTS", "DIENSTPLAENE");
  const { id } = await params;
  const event = await db.event.findFirst({
    where: { id, clubId: user.clubId },
    include: {
      shifts: { orderBy: [{ startsAt: "asc" }, { title: "asc" }], include: { signups: { orderBy: { createdAt: "asc" }, include: { member: true } } } },
    },
  });
  if (!event) notFound();
  const canWrite = can(user.role, "events:write");
  const members = canWrite
    ? await db.member.findMany({
        where: { clubId: user.clubId, status: { not: "AUSGETRETEN" } },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        select: { id: true, firstName: true, lastName: true },
      })
    : [];
  const total = event.shifts.reduce((n, s) => n + s.slots, 0);
  const filled = event.shifts.reduce((n, s) => n + Math.min(s.signups.length, s.slots), 0);

  return (
    <>
      <PageHeader
        title={`Dienstplan: ${event.title}`}
        description={`${formatDateTime(event.startsAt)}${event.location ? `, ${event.location}` : ""}${total ? ` · ${filled} von ${total} Plätzen besetzt` : ""}`}
        actions={
          <Link href="/events" className="text-muted text-sm hover:underline">
            Zurück zu den Terminen
          </Link>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {event.shifts.length === 0 ? (
            <EmptyState title="Noch keine Dienste">Lege rechts Dienste an. Mitglieder tragen sich dann im Mitgliederbereich selbst ein.</EmptyState>
          ) : (
            event.shifts.map((s) => {
              const free = s.slots - s.signups.length;
              const taken = new Set(s.signups.map((x) => x.memberId));
              return (
                <Panel
                  key={s.id}
                  title={s.title}
                  actions={<Badge tone={free <= 0 ? "ok" : "warn"}>{free <= 0 ? "voll besetzt" : `${free} ${free === 1 ? "Platz" : "Plätze"} frei`}</Badge>}
                >
                  <p className="text-muted text-sm">
                    {shiftTime(s)} · {s.slots} {s.slots === 1 ? "Person" : "Personen"}
                    {s.notes ? ` · ${s.notes}` : ""}
                  </p>
                  <ul className="mt-3 space-y-1" data-testid="shift-signups">
                    {s.signups.map((x) => (
                      <li key={x.id} className="flex items-center gap-2">
                        <span>
                          {x.member.firstName} {x.member.lastName}
                        </span>
                        {canWrite && (
                          <ActionButton action={removeSignup} fields={{ id: x.id }} variant="ghost">
                            <X className="size-3.5" aria-label={`${x.member.firstName} ${x.member.lastName} austragen`} />
                          </ActionButton>
                        )}
                      </li>
                    ))}
                    {s.signups.length === 0 && <li className="text-muted text-sm">Noch niemand eingetragen.</li>}
                  </ul>
                  {canWrite && (
                    <div className="border-line mt-4 flex flex-wrap items-center gap-3 border-t pt-4">
                      {free > 0 && (
                        <form action={assignShift} className="flex gap-2">
                          <input type="hidden" name="id" value={s.id} />
                          <select
                            name="memberId"
                            aria-label={`Mitglied für ${s.title} eintragen`}
                            className="border-line bg-surface h-8 rounded-md border px-2 text-sm"
                          >
                            {members
                              .filter((m) => !taken.has(m.id))
                              .map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.lastName} {m.firstName}
                                </option>
                              ))}
                          </select>
                          <Button type="submit" size="sm" variant="secondary">
                            Eintragen
                          </Button>
                        </form>
                      )}
                      <span className="ml-auto">
                        <ActionButton action={deleteShift} fields={{ id: s.id }} variant="ghost" confirm={`Dienst „${s.title}“ löschen?`}>
                          Dienst löschen
                        </ActionButton>
                      </span>
                    </div>
                  )}
                </Panel>
              );
            })
          )}
        </div>
        {canWrite && (
          <Panel title="Neuer Dienst">
            <ShiftForm action={addShift.bind(null, event.id)} defaultStart={toDateTimeInput(event.startsAt)} />
          </Panel>
        )}
      </div>
    </>
  );
}
