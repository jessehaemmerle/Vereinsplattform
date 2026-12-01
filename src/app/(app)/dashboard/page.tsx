import Link from "next/link";
import { Cake, Medal } from "lucide-react";
import { db } from "@/lib/db";
import { currentFeeYear } from "@/lib/fee-year";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { activeLicense } from "@/lib/license";
import { balance } from "@/lib/finance";
import { formatDate, formatDateTime, formatEur, ageOn, daysFromNow, viennaDay, viennaYear } from "@/lib/format";
import { Notice, PageHeader, Panel } from "@/components/ui/misc";
import { hasFeature } from "@/lib/features";
import { jubileeLabel, upcomingJubilees } from "@/lib/jubilees";

export const metadata = { title: "Übersicht" };

const ACTIONS: Record<string, string> = {
  login: "hat sich angemeldet",
  branding_updated: "hat das Erscheinungsbild geändert",
  impersonation_started: "hat sich als Plattform-Admin angemeldet",
  slug_changed: "hat die Adresse des Vereins geändert",
  member_created: "hat ein Mitglied angelegt",
  member_updated: "hat ein Mitglied geändert",
  member_deleted: "hat ein Mitglied gelöscht",
  members_imported: "hat Mitglieder importiert",
  fee_toggled: "hat einen Beitrag verbucht",
  fee_year_started: "hat ein neues Beitragsjahr begonnen",
  fee_year_reverted: "hat das Beitragsjahr zurückgesetzt",
  fee_category_saved: "hat eine Beitragskategorie gespeichert",
  fee_category_deleted: "hat eine Beitragskategorie gelöscht",
  event_response: "hat auf einen Termin geantwortet",
  attendance_recorded: "hat die Anwesenheit erfasst",
  item_created: "hat einen Gegenstand ins Inventar aufgenommen",
  item_updated: "hat einen Gegenstand im Inventar geändert",
  item_deleted: "hat einen Gegenstand aus dem Inventar gelöscht",
  item_lent: "hat etwas verliehen",
  item_returned: "hat etwas zurückgenommen",
  meeting_created: "hat eine Versammlung angelegt",
  meeting_updated: "hat eine Versammlung geändert",
  meeting_deleted: "hat eine Versammlung gelöscht",
  meeting_invited: "hat zu einer Versammlung eingeladen",
  resolution_added: "hat einen Beschluss festgehalten",
  invoice_auto_reminded: "hat automatisch an eine Zahlung erinnert",
  mandate_granted: "hat ein Lastschrift-Mandat erteilt",
  mandate_revoked: "hat ein Lastschrift-Mandat widerrufen",
  direct_debit_created: "hat eine Lastschrift erstellt",
  direct_debit_booked: "hat eine Lastschrift verbucht",
  direct_debit_returned: "hat eine Rücklastschrift erfasst",
  direct_debit_item_removed: "hat einen Einzug aus einer Lastschrift entfernt",
  statement_imported: "hat einen Kontoauszug importiert",
  statement_applied: "hat Zahlungen aus dem Kontoauszug übernommen",
  fee_invoices_created: "hat Beitragsrechnungen erstellt",
  initial_password_changed: "hat das Einmal-Passwort durch ein eigenes ersetzt",
  one_time_password_created: "hat ein Einmal-Passwort vergeben",
  transaction_created: "hat eine Buchung erfasst",
  transaction_updated: "hat eine Buchung geändert",
  transaction_deleted: "hat eine Buchung gelöscht",
  event_created: "hat einen Termin angelegt",
  event_updated: "hat einen Termin geändert",
  event_deleted: "hat einen Termin gelöscht",
  document_uploaded: "hat ein Dokument hochgeladen",
  circular_sent: "hat ein Rundschreiben gesendet",
  member_access_requested: "hat einen Mitgliederzugang angefordert",
  settings_updated: "hat Vereinsdaten geändert",
  user_invited: "hat einen Zugang angelegt",
  application_received: "hat online die Mitgliedschaft beantragt",
  application_accepted: "hat einen Beitrittsantrag angenommen",
  application_rejected: "hat einen Beitrittsantrag abgelehnt",
  group_saved: "hat eine Gruppe gespeichert",
  group_members_saved: "hat die Mitglieder einer Gruppe geändert",
  group_deleted: "hat eine Gruppe gelöscht",
  shift_created: "hat einen Dienst angelegt",
  shift_deleted: "hat einen Dienst gelöscht",
  shift_joined: "hat sich für einen Dienst eingetragen",
  shift_left: "hat sich aus einem Dienst ausgetragen",
  honor_added: "hat eine Ehrung eingetragen",
  audit_query: "hat eine Rückfrage zur Rechnungsprüfung gestellt",
  audit_answer: "hat eine Rückfrage der Rechnungsprüfer beantwortet",
  audit_completed: "hat die Rechnungsprüfung abgeschlossen",
  audit_reopened: "hat die Rechnungsprüfung wieder geöffnet",
  budget_saved: "hat das Budget geändert",
};

function upcomingBirthdays(members: { id: string; firstName: string; lastName: string; birthday: Date | null }[], days = 30) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return members
    .filter((m) => m.birthday)
    .map((m) => {
      const b = m.birthday!;
      let next = new Date(today.getFullYear(), b.getUTCMonth(), b.getUTCDate());
      if (next < today) next = new Date(today.getFullYear() + 1, b.getUTCMonth(), b.getUTCDate());
      return { ...m, next, turns: ageOn(b, next) };
    })
    .filter((m) => (m.next.getTime() - today.getTime()) / 86_400_000 <= days)
    .sort((a, b) => a.next.getTime() - b.next.getTime());
}

function expiresWithin(date: Date, days: number) {
  return date.getTime() - Date.now() < days * 86_400_000;
}

export default async function DashboardPage() {
  const user = await requirePermission("members:read");
  const clubId = user.clubId;
  const year = currentFeeYear(user.club);
  const mods = new Set(user.club.modules);
  const showFinance = mods.has("FINANZEN") && can(user.role, "finance:read");

  const [license, memberCounts, unpaid, events, txs, birthdays, activity] = await Promise.all([
    activeLicense(clubId),
    db.member.groupBy({ by: ["status"], where: { clubId }, _count: true }),
    db.member.aggregate({
      where: { clubId, status: { not: "AUSGETRETEN" }, fee: { gt: 0 }, OR: [{ feePaidYear: null }, { feePaidYear: { not: year } }] },
      _count: true,
      _sum: { fee: true },
    }),
    mods.has("EVENTS") ? db.event.findMany({ where: { clubId, startsAt: { gte: new Date() } }, orderBy: { startsAt: "asc" }, take: 5 }) : [],
    showFinance ? db.transaction.findMany({ where: { clubId }, select: { type: true, amount: true, date: true, category: true } }) : [],
    db.member.findMany({
      where: { clubId, status: { not: "AUSGETRETEN" }, birthday: { not: null } },
      select: { id: true, firstName: true, lastName: true, birthday: true },
    }),
    db.activity.findMany({ where: { clubId, action: { not: "login" } }, orderBy: { createdAt: "desc" }, take: 8, include: { user: true } }),
  ]);
  const counts = Object.fromEntries(memberCounts.map((c) => [c.status, c._count]));
  const activeMembers = (counts.AKTIV ?? 0) + (counts.PASSIV ?? 0) + (counts.EHRENMITGLIED ?? 0);
  const cash = balance(txs, user.club.openingBalance);
  const thisYear = txs.filter((t) => t.date.getUTCFullYear() === year);
  const income = balance(
    thisYear.filter((t) => t.type === "EINNAHME"),
    0,
  );
  const expense = Math.abs(
    balance(
      thisYear.filter((t) => t.type === "AUSGABE"),
      0,
    ),
  ); // abs avoids "-€ 0,00"
  const bdays = upcomingBirthdays(birthdays);

  // things waiting for someone on the board
  const club = user.club;
  const todo: { href: string; text: string }[] = [];
  const [applications, queries, openAudit, thinShifts, jubileeMembers] = await Promise.all([
    hasFeature(club, "BEITRITT") ? db.membershipApplication.count({ where: { clubId } }) : 0,
    showFinance && can(user.role, "finance:write")
      ? db.auditCheck.findMany({ where: { audit: { clubId, completedAt: null }, state: "QUERY", answer: null }, select: { audit: { select: { year: true } } } })
      : [],
    mods.has("FINANZEN") && can(user.role, "audit:write") ? db.audit.findUnique({ where: { clubId_year: { clubId, year: viennaYear() - 1 } } }) : null,
    hasFeature(club, "DIENSTPLAENE") && mods.has("EVENTS") && can(user.role, "events:write")
      ? db.shift.findMany({
          where: { clubId, startsAt: { gt: new Date(), lt: daysFromNow(14) } },
          select: { slots: true, eventId: true, event: { select: { title: true } }, _count: { select: { signups: true } } },
        })
      : [],
    hasFeature(club, "EHRUNGEN")
      ? db.member.findMany({
          where: { clubId, status: { not: "AUSGETRETEN" } },
          select: { id: true, firstName: true, lastName: true, birthday: true, joinedAt: true },
        })
      : [],
  ]);
  if (applications)
    todo.push({
      href: "/mitglieder/antraege",
      text: `${applications} ${applications === 1 ? "Beitrittsantrag wartet" : "Beitrittsanträge warten"} auf eure Entscheidung`,
    });
  if (queries.length)
    todo.push({
      href: `/pruefung/${queries[0].audit.year}?filter=rueckfragen`,
      text: `${queries.length} ${queries.length === 1 ? "Rückfrage" : "Rückfragen"} der Rechnungsprüfer offen`,
    });
  if (can(user.role, "audit:write") && mods.has("FINANZEN") && !openAudit?.completedAt)
    todo.push({ href: `/pruefung/${viennaYear() - 1}`, text: `Rechnungsprüfung ${viennaYear() - 1} ${openAudit ? "fortsetzen" : "beginnen"}` });
  const understaffed = new Map<string, { title: string; free: number }>();
  for (const s of thinShifts) {
    const free = s.slots - s._count.signups;
    if (free > 0) understaffed.set(s.eventId, { title: s.event.title, free: (understaffed.get(s.eventId)?.free ?? 0) + free });
  }
  for (const [eventId, e] of understaffed)
    todo.push({ href: `/events/${eventId}/dienste`, text: `${e.title}: noch ${e.free} ${e.free === 1 ? "Helferplatz" : "Helferplätze"} frei` });
  const jubilees = upcomingJubilees(jubileeMembers, viennaDay(), 60);

  return (
    <>
      <PageHeader title={`Servus, ${user.name.split(" ")[0]}`} description={`${user.club.name} am ${formatDate(new Date())}`} />
      {!license && (
        <div className="mb-6">
          <Notice tone="danger">Für diesen Verein ist keine gültige Lizenz hinterlegt. Du kannst alles ansehen, aber nichts ändern.</Notice>
        </div>
      )}
      {license?.validUntil && expiresWithin(license.validUntil, 30) && (
        <div className="mb-6">
          <Notice tone="warn">Die Lizenz läuft am {formatDate(license.validUntil)} ab.</Notice>
        </div>
      )}

      {todo.length > 0 && (
        <section aria-label="Zu erledigen" className="mb-6">
          <Notice tone="warn">
            <ul className="space-y-1" data-testid="dashboard-todo">
              {todo.map((t) => (
                <li key={t.href + t.text}>
                  <Link href={t.href} className="font-medium hover:underline">
                    {t.text}
                  </Link>
                </li>
              ))}
            </ul>
          </Notice>
        </section>
      )}

      {showFinance && (
        <section aria-label="Kassastand" className="bg-loden dark:text-paper mb-8 rounded-lg p-6 text-white sm:p-8">
          <p className="text-sm opacity-80">Kassastand</p>
          <p className="tabular mt-1 text-[44px] leading-none font-semibold tracking-[-0.02em] sm:text-[56px]">{formatEur(cash)}</p>
          <div className="mt-6 flex flex-wrap gap-x-10 gap-y-2 text-sm">
            <span>
              <span className="opacity-75">Einnahmen {year} </span>
              <strong>{formatEur(income)}</strong>
            </span>
            <span>
              <span className="opacity-75">Ausgaben {year} </span>
              <strong>{formatEur(expense)}</strong>
            </span>
            <Link href="/finanzen" className="underline-offset-4 hover:underline">
              Zum Kassabuch
            </Link>
          </div>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Mitglieder">
          <p className="text-3xl font-semibold">{activeMembers}</p>
          <p className="text-muted text-sm">
            {counts.AKTIV ?? 0} aktiv · {counts.PASSIV ?? 0} passiv · {counts.EHRENMITGLIED ?? 0} Ehrenmitglieder
          </p>
          {unpaid._count > 0 && (
            <Link href="/mitglieder?status=offen" className="bg-brass-soft text-brass mt-4 block rounded-md px-3 py-2 text-sm hover:underline">
              {unpaid._count} {unpaid._count === 1 ? "Beitrag" : "Beiträge"} {year} offen ({formatEur(unpaid._sum.fee)})
            </Link>
          )}
          {license?.maxMembers && <p className="text-muted mt-3 text-xs">Lizenz: bis {license.maxMembers} Mitglieder</p>}
        </Panel>
        <Panel title="Nächste Termine">
          {events.length === 0 ? (
            <p className="text-muted text-sm">Keine Termine geplant.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {events.map((e) => (
                <li key={e.id}>
                  <p className="font-medium">{e.title}</p>
                  <p className="text-muted">{formatDateTime(e.startsAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Geburtstage, nächste 30 Tage">
          {bdays.length === 0 ? (
            <p className="text-muted text-sm">Keine.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {bdays.slice(0, 8).map((m) => (
                <li key={m.id} className="flex items-center gap-2">
                  <Cake className="text-brass size-4 shrink-0" />
                  <Link href={`/mitglieder/${m.id}`} className="flex-1 hover:underline">
                    {m.firstName} {m.lastName}
                  </Link>
                  <span className="text-muted">
                    {formatDate(m.next).slice(0, 6)} · {m.turns}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {hasFeature(club, "EHRUNGEN") && (
        <Panel
          title="Jubiläen, nächste 60 Tage"
          className="mt-6"
          actions={
            <Link href="/mitglieder/jubilaeen" className="text-loden text-sm hover:underline">
              Ganzes Jahr
            </Link>
          }
        >
          {jubilees.length === 0 ? (
            <p className="text-muted text-sm">Keine runden Geburtstage oder Mitgliedsjubiläen.</p>
          ) : (
            <ul className="grid gap-2 text-sm sm:grid-cols-2">
              {jubilees.slice(0, 12).map((j) => (
                <li key={`${j.member.id}-${j.kind}-${j.years}`} className="flex items-center gap-2">
                  {j.kind === "birthday" ? <Cake className="text-brass size-4 shrink-0" /> : <Medal className="text-loden size-4 shrink-0" />}
                  <Link href={`/mitglieder/${j.member.id}`} className="hover:underline">
                    {j.member.firstName} {j.member.lastName}
                  </Link>
                  <span className="text-muted">
                    {jubileeLabel(j)}, {formatDate(j.date).slice(0, 6)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}

      <Panel title="Zuletzt passiert" className="mt-6">
        {activity.length === 0 ? (
          <p className="text-muted text-sm">Noch keine Aktivität.</p>
        ) : (
          <ul className="divide-line divide-y text-sm">
            {activity.map((a) => (
              <li key={a.id} className="flex flex-col justify-between gap-1 py-2 sm:flex-row">
                <span>
                  <strong className="font-medium">{a.user?.name ?? "Jemand"}</strong> {ACTIONS[a.action] ?? a.action}
                  {a.detail && <span className="text-muted"> – {a.detail}</span>}
                </span>
                <span className="text-muted shrink-0">{formatDateTime(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </>
  );
}
