import Link from "next/link";
import { Plus, ScrollText } from "lucide-react";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDate, formatDateTime } from "@/lib/format";
import { daysUntil, inviteBy } from "@/lib/meetings";
import { LinkButton } from "@/components/ui/button";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { NoticeDaysForm } from "./forms";
import { saveNoticeDays } from "./actions";

export const metadata = { title: "Versammlungen" };

export default async function MeetingsPage() {
  const user = await staff("notes:read", "NOTIZEN");
  const meetings = await db.meeting.findMany({
    where: { clubId: user.clubId },
    orderBy: { startsAt: "desc" },
    include: { _count: { select: { resolutions: true } } },
  });
  const canWrite = can(user.role, "notes:write");
  const notice = user.club.meetingNoticeDays;

  return (
    <>
      <PageHeader
        title="Versammlungen"
        description="Generalversammlungen und Sitzungen: Tagesordnung, Einladung mit Frist, Protokoll und Beschlüsse."
        actions={
          <>
            <LinkButton href="/versammlungen/beschluesse" variant="secondary">
              <ScrollText className="size-4" /> Beschlusssammlung
            </LinkButton>
            {canWrite && (
              <LinkButton href="/versammlungen/neu">
                <Plus className="size-4" /> Versammlung anlegen
              </LinkButton>
            )}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        {meetings.length === 0 ? (
          <EmptyState
            title="Noch keine Versammlung"
            action={canWrite ? <LinkButton href="/versammlungen/neu">Generalversammlung planen</LinkButton> : undefined}
          >
            Lege die nächste Generalversammlung an. Die Tagesordnung ist schon vorausgefüllt.
          </EmptyState>
        ) : (
          <ul className="divide-line border-line bg-surface divide-y self-start rounded-lg border">
            {meetings.map((m) => {
              const left = daysUntil(m.startsAt);
              const due = inviteBy(m.startsAt, notice);
              return (
                <li key={m.id} className="p-5">
                  <Link href={`/versammlungen/${m.id}`} className="hover:text-loden font-medium hover:underline">
                    {m.title}
                  </Link>
                  <p className="text-muted mt-0.5 text-sm">
                    {formatDateTime(m.startsAt)}
                    {m.location ? `, ${m.location}` : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {m.invitationSentAt ? (
                      <Badge tone="ok">eingeladen am {formatDate(m.invitationSentAt)}</Badge>
                    ) : left >= 0 ? (
                      <Badge tone={left < notice ? "danger" : "warn"}>Einladung bis {formatDate(due)}</Badge>
                    ) : null}
                    {m.minutes && <Badge>Protokoll</Badge>}
                    {m._count.resolutions > 0 && <Badge tone="loden">{m._count.resolutions} Beschlüsse</Badge>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        <Panel title="Einladungsfrist">
          {can(user.role, "club:manage") ? (
            <NoticeDaysForm action={saveNoticeDays} days={notice} />
          ) : (
            <p className="text-sm">{notice} Tage vor der Versammlung</p>
          )}
          <p className="text-muted mt-3 text-sm">Steht in euren Statuten. Die Plattform erinnert daran und warnt, wenn eine Einladung zu spät hinausgeht.</p>
        </Panel>
      </div>
    </>
  );
}
