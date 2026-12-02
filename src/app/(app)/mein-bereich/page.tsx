import { redirect } from "next/navigation";
import { FileText } from "lucide-react";
import { db } from "@/lib/db";
import { currentFeeYear } from "@/lib/fee-year";
import { requireClubUser } from "@/lib/auth";
import { daysFromNow, formatDate, formatDateTime, formatEur } from "@/lib/format";
import { clubUrl } from "@/lib/hosts";
import { Badge, Dl, PageHeader, Panel } from "@/components/ui/misc";
import { STATUS_LABELS } from "@/app/(app)/mitglieder/schema";
import { PasswordForm } from "@/app/(app)/einstellungen/forms";
import { ContactForm } from "./contact-form";
import { RsvpButtons } from "./rsvp-buttons";
import { MandateForm } from "./mandate";
import { grantMandate, revokeMandate } from "./actions";
import { formatIban } from "@/lib/sepa";
import { ActionButton } from "@/components/ui/confirm-form";
import { CalendarSubscribe } from "@/components/calendar-subscribe";
import { visibleEventsFor } from "@/lib/groups";
import { shiftTime } from "@/lib/shifts";
import { hasFeature } from "@/lib/features";
import { renewOwnCalendarLink, toggleShift } from "./actions";
import { PushToggle } from "@/components/push-toggle";

export const metadata = { title: "Mein Bereich" };

export default async function MemberAreaPage() {
  const user = await requireClubUser();
  const member = user.member;
  if (!member) redirect("/dashboard");
  const club = user.club;
  const year = currentFeeYear(club);
  const paid = member.feePaidYear === year;
  const loans = await db.loan.findMany({ where: { memberId: member.id, returnedAt: null }, include: { item: true }, orderBy: { lentAt: "asc" } });
  const withShifts = hasFeature(club, "DIENSTPLAENE") && club.modules.includes("EVENTS");
  const [events, docs, shifts] = await Promise.all([
    club.modules.includes("EVENTS")
      ? db.event.findMany({
          where: { clubId: club.id, public: true, startsAt: { gte: new Date() }, ...visibleEventsFor(club, member.id) },
          orderBy: { startsAt: "asc" },
          take: 10,
          include: { responses: { where: { memberId: member.id } }, group: { select: { name: true } } },
        })
      : [],
    club.modules.includes("DOKUMENTE") ? db.document.findMany({ where: { clubId: club.id, visibleToMembers: true }, orderBy: { createdAt: "desc" } }) : [],
    withShifts
      ? db.shift.findMany({
          where: {
            clubId: club.id,
            startsAt: { gt: new Date(), lt: daysFromNow(120) },
            event: { public: true, ...visibleEventsFor(club, member.id) },
          },
          orderBy: [{ startsAt: "asc" }, { title: "asc" }],
          take: 200,
          include: { event: { select: { title: true } }, signups: { select: { memberId: true } } },
        })
      : [],
  ]);

  return (
    <>
      <PageHeader title={`Hallo ${member.firstName}`} description={`Dein Bereich beim ${club.name}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title={`Mitgliedsbeitrag ${year}`}>
          {Number(member.fee) === 0 ? (
            <p>Du bist beitragsfrei.</p>
          ) : paid ? (
            <p className="flex items-center gap-3">
              <span className="text-2xl font-semibold">{formatEur(member.fee)}</span> <Badge tone="ok">bezahlt – danke!</Badge>
            </p>
          ) : (
            <>
              <p className="flex items-center gap-3">
                <span className="text-2xl font-semibold">{formatEur(member.fee)}</span> <Badge tone="warn">offen</Badge>
              </p>
              {club.iban && (
                <div className="mt-4 space-y-1 text-sm">
                  <p className="text-muted">Bitte überweise an</p>
                  <p className="font-medium">{club.name}</p>
                  <p className="font-mono">{club.iban.replace(/(.{4})/g, "$1 ").trim()}</p>
                  {club.bankName && <p className="text-muted">{club.bankName}</p>}
                  <p className="text-muted">
                    Verwendungszweck: Beitrag {year} {member.firstName} {member.lastName}
                  </p>
                </div>
              )}
            </>
          )}
        </Panel>
        <Panel title="Meine Mitgliedschaft">
          <Dl
            items={[
              ["Status", STATUS_LABELS[member.status]],
              ["Funktion", member.function],
              ["Mitglied seit", formatDate(member.joinedAt)],
              ["E-Mail", member.email],
            ]}
          />
          <p className="text-muted mt-4 text-sm">
            Für Änderungen an Name, E-Mail oder Status wende dich an den Vorstand{club.email ? ` (${club.email})` : ""}.
          </p>
        </Panel>
        {club.modules.includes("EVENTS") && (
          <Panel title="Nächste Termine">
            {events.length === 0 ? (
              <p className="text-muted text-sm">Gerade ist nichts geplant.</p>
            ) : (
              <ul className="space-y-3">
                {events.map((e) => (
                  <li key={e.id}>
                    <p className="font-medium">
                      {e.title} {e.group && <Badge tone="loden">{e.group.name}</Badge>}
                    </p>
                    <p className="text-muted text-sm">
                      {formatDateTime(e.startsAt)}
                      {e.location ? ` · ${e.location}` : ""}
                    </p>
                    {e.description && <p className="mt-1 text-sm">{e.description}</p>}
                    {e.rsvp && <RsvpButtons eventId={e.id} title={e.title} current={e.responses[0]?.status ?? null} comment={e.responses[0]?.comment ?? ""} />}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-5 mb-2 text-sm font-medium">In deinen Kalender übernehmen</p>
            <CalendarSubscribe url={clubUrl(club.slug, `/api/kalender/${member.calendarToken}.ics`)} />
            <p className="text-muted mt-2 text-xs">Das ist dein persönlicher Link. Bitte gib ihn nicht weiter.</p>
            <div className="mt-1">
              <ActionButton
                action={renewOwnCalendarLink}
                variant="ghost"
                confirm="Neuen Link erstellen? Dein bisheriges Kalender-Abo funktioniert dann nicht mehr."
              >
                Neuen Link erstellen
              </ActionButton>
            </div>
          </Panel>
        )}
        {withShifts && shifts.length > 0 && (
          <Panel title="Helferdienste">
            <ul className="divide-line divide-y" data-testid="member-shifts">
              {shifts.map((s) => {
                const mine = s.signups.some((x) => x.memberId === member.id);
                const free = s.slots - s.signups.length;
                return (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <p className="font-medium">
                        {s.title} <span className="text-muted font-normal">· {s.event.title}</span>
                      </p>
                      <p className="text-muted text-sm">
                        {shiftTime(s)} · {mine ? "du bist dabei" : free > 0 ? `${free} von ${s.slots} frei` : "voll besetzt"}
                      </p>
                    </div>
                    {(mine || free > 0) && (
                      <form action={toggleShift}>
                        <input type="hidden" name="shiftId" value={s.id} />
                        <button
                          aria-label={`${mine ? "Austragen aus" : "Eintragen für"} ${s.title} ${s.event.title}`}
                          className={
                            mine ? "border-line hover:border-danger h-8 rounded-md border px-3 text-sm" : "bg-loden h-8 rounded-md px-3 text-sm text-white"
                          }
                        >
                          {mine ? "Austragen" : "Ich helfe"}
                        </button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
        {club.modules.includes("DOKUMENTE") && (
          <Panel title="Dokumente">
            {docs.length === 0 ? (
              <p className="text-muted text-sm">Noch keine Dokumente freigegeben.</p>
            ) : (
              <ul className="space-y-2">
                {docs.map((d) => (
                  <li key={d.id}>
                    <a href={`/api/dokumente/${d.id}`} className="hover:text-loden flex items-start gap-2 hover:underline">
                      <FileText className="text-loden mt-0.5 size-4 shrink-0" />
                      <span>
                        {d.originalName}
                        {d.description && <span className="text-muted block text-sm">{d.description}</span>}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        {loans.length > 0 && (
          <Panel title="Bei dir ausgeliehen">
            <ul className="space-y-2 text-sm">
              {loans.map((l) => (
                <li key={l.id}>
                  <span className="font-medium">{l.item.name}</span>
                  {l.item.identifier && <span className="text-muted"> (Nr. {l.item.identifier})</span>}
                  <span className="text-muted block">
                    seit {formatDate(l.lentAt)}
                    {l.dueAt ? `, bitte bis ${formatDate(l.dueAt)} zurückgeben` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {club.creditorId && club.iban && club.modules.includes("FINANZEN") && Number(member.fee) > 0 && (
          <Panel title="Beitrag per Lastschrift">
            {member.sepaMandateRef ? (
              <div className="space-y-3 text-sm" data-testid="mandate-active">
                <p>
                  Der Beitrag wird von deinem Konto <span className="font-mono">{formatIban(member.sepaIban ?? "")}</span> eingezogen.
                </p>
                <p className="text-muted">
                  Mandatsreferenz {member.sepaMandateRef} vom {formatDate(member.sepaMandateDate)}, Gläubiger-ID {club.creditorId}
                </p>
                <ActionButton
                  action={revokeMandate}
                  variant="ghost"
                  confirm="Lastschrift-Mandat widerrufen? Du zahlst den Beitrag dann wieder per Überweisung."
                >
                  Mandat widerrufen
                </ActionButton>
              </div>
            ) : (
              <>
                <p className="text-muted mb-4 text-sm">
                  Bequemer als jedes Jahr zu überweisen: Der Verein zieht deinen Beitrag ein. Du wirst vorher per E-Mail informiert.
                </p>
                <MandateForm
                  action={grantMandate}
                  club={{ name: club.name, creditorId: club.creditorId }}
                  defaultHolder={`${member.firstName} ${member.lastName}`}
                />
              </>
            )}
          </Panel>
        )}
        <Panel title="Benachrichtigungen und App">
          <PushToggle />
        </Panel>
        <Panel title="Meine Kontaktdaten">
          <ContactForm member={member} />
        </Panel>
        <Panel title="Passwort ändern">
          <PasswordForm />
        </Panel>
      </div>
    </>
  );
}
