import Link from "next/link";
import { notFound } from "next/navigation";
import { FileDown } from "lucide-react";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDate, formatDateTime, toDateTimeInput } from "@/lib/format";
import { agendaItems, daysUntil, invitationText, inviteBy, RESULT_LABELS, RESULT_TONES } from "@/lib/meetings";
import { buttonClass } from "@/components/ui/button";
import { Badge, Notice, PageHeader, Panel } from "@/components/ui/misc";
import { ActionButton } from "@/components/ui/confirm-form";
import { InvitationForm, MeetingForm, MinutesForm, ResolutionForm } from "../forms";
import { addResolution, deleteMeeting, deleteResolution, saveMeeting, saveMinutes, sendInvitation } from "../actions";

export const metadata = { title: "Versammlung" };

export default async function MeetingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ bearbeiten?: string }> }) {
  const user = await staff("notes:read", "NOTIZEN");
  const { id } = await params;
  const editing = (await searchParams).bearbeiten === "1";
  const meeting = await db.meeting.findFirst({ where: { id, clubId: user.clubId }, include: { resolutions: { orderBy: { position: "asc" } } } });
  if (!meeting) notFound();
  const canWrite = can(user.role, "notes:write");
  const canInvite = can(user.role, "mail:send");
  const invitation = await db.emailLog.findFirst({
    where: { clubId: user.clubId, meetingId: id },
    orderBy: { sentAt: "desc" },
    select: { id: true, failed: true },
  });
  const items = agendaItems(meeting.agenda);
  const left = daysUntil(meeting.startsAt);
  const notice = user.club.meetingNoticeDays;
  const minutesTemplate = [
    `Protokoll der ${meeting.title}`,
    `Datum: ${formatDateTime(meeting.startsAt)}${meeting.location ? `, ${meeting.location}` : ""}`,
    "Anwesend: ",
    "Vorsitz: ",
    "Protokoll: ",
    "",
    ...items.map((t, i) => `${i + 1}. ${t}\n`),
  ].join("\n");

  if (editing && canWrite) {
    return (
      <>
        <PageHeader title={`${meeting.title} bearbeiten`} />
        <MeetingForm
          action={saveMeeting.bind(null, meeting.id)}
          meeting={{
            title: meeting.title,
            startsAt: toDateTimeInput(meeting.startsAt),
            location: meeting.location ?? "",
            agenda: meeting.agenda,
            calendar: !!meeting.eventId,
          }}
          canCalendar={user.club.modules.includes("EVENTS")}
        />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={meeting.title}
        description={`${formatDateTime(meeting.startsAt)}${meeting.location ? `, ${meeting.location}` : ""}`}
        actions={
          <>
            <a href={`/api/versammlungen/${meeting.id}/protokoll`} className={buttonClass("secondary")}>
              <FileDown className="size-4" /> Protokoll als PDF
            </a>
            {canWrite && (
              <>
                <Link href={`/versammlungen/${meeting.id}?bearbeiten=1`} className={buttonClass("secondary")}>
                  Bearbeiten
                </Link>
                <ActionButton
                  action={deleteMeeting}
                  fields={{ id: meeting.id }}
                  variant="danger"
                  size="md"
                  confirm="Versammlung samt Protokoll und Beschlüssen löschen?"
                >
                  Löschen
                </ActionButton>
              </>
            )}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          <Panel title="Beschlüsse">
            {meeting.resolutions.length === 0 ? (
              <p className="text-muted mb-4 text-sm">Noch keine Beschlüsse festgehalten.</p>
            ) : (
              <ol className="divide-line mb-5 divide-y">
                {meeting.resolutions.map((r) => (
                  <li key={r.id} className="flex gap-3 py-3">
                    <span className="text-muted w-6 shrink-0">{r.position}.</span>
                    <div className="flex-1">
                      <p className="whitespace-pre-wrap">{r.text}</p>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                        <Badge tone={RESULT_TONES[r.result]}>{RESULT_LABELS[r.result]}</Badge>
                        {(r.votesYes ?? r.votesNo ?? r.votesAbstain) !== null && (
                          <span className="text-muted">
                            {r.votesYes ?? 0} dafür, {r.votesNo ?? 0} dagegen, {r.votesAbstain ?? 0} Enthaltungen
                          </span>
                        )}
                      </p>
                    </div>
                    {canWrite && (
                      <ActionButton action={deleteResolution} fields={{ id: r.id }} variant="ghost" confirm="Beschluss entfernen?">
                        Entfernen
                      </ActionButton>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {canWrite && <ResolutionForm action={addResolution.bind(null, meeting.id)} />}
          </Panel>
          <Panel title="Protokoll">
            {canWrite ? (
              <MinutesForm action={saveMinutes.bind(null, meeting.id)} minutes={meeting.minutes ?? ""} template={minutesTemplate} />
            ) : meeting.minutes ? (
              <p className="text-sm whitespace-pre-wrap">{meeting.minutes}</p>
            ) : (
              <p className="text-muted text-sm">Noch kein Protokoll.</p>
            )}
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title="Tagesordnung">
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {items.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ol>
          </Panel>
          <Panel title="Einladung">
            {meeting.invitationSentAt ? (
              <p className="mb-4 text-sm" data-testid="invitation-sent">
                Gesendet am {formatDateTime(meeting.invitationSentAt)} an {meeting.invitationCount ?? 0} Mitglieder.
                {invitation && canInvite && (
                  <>
                    {" "}
                    {invitation.failed > 0 && <span className="text-danger">{invitation.failed} fehlgeschlagen. </span>}
                    <Link href={`/nachrichten/versand/${invitation.id}`} className="text-loden underline">
                      Versandprotokoll
                    </Link>
                  </>
                )}
              </p>
            ) : left >= 0 ? (
              <div className="mb-4">
                <Notice tone={left < notice ? "danger" : "info"}>
                  {left < notice
                    ? `Die Einladungsfrist von ${notice} Tagen ist schon vorbei (noch ${left} Tage bis zur Versammlung).`
                    : `Einladung bis spätestens ${formatDate(inviteBy(meeting.startsAt, notice))} senden (${notice} Tage laut Statuten).`}
                </Notice>
              </div>
            ) : null}
            {canInvite && left >= 0 ? (
              <InvitationForm
                action={sendInvitation.bind(null, meeting.id)}
                subject={`Einladung zur ${meeting.title}`}
                body={invitationText({
                  club: user.club.name,
                  title: meeting.title,
                  when: `${formatDateTime(meeting.startsAt)} Uhr`,
                  location: meeting.location,
                  agenda: meeting.agenda,
                })}
                late={left < notice}
              />
            ) : (
              !meeting.invitationSentAt && <p className="text-muted text-sm">Einladen dürfen Vereins-Admin und Schriftführer.</p>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
