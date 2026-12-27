import { activityLabel } from "@/lib/activity-labels";
import Link from "next/link";
import { Cake, Medal } from "lucide-react";
import { db } from "@/lib/db";
import { currentFeeYear, feeDueWhere, feeYearOverdue, openFeeWhere } from "@/lib/fee-year";
import { requirePermission } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { activeLicense } from "@/lib/license";
import { formatDate, formatDateTime, formatEur, daysFromNow, viennaDay, viennaYear, yearRange } from "@/lib/format";
import { Notice, PageHeader, Panel } from "@/components/ui/misc";
import { hasFeature } from "@/lib/features";
import { anniversary, jubileeLabel, upcomingJubilees } from "@/lib/jubilees";

export const metadata = { title: "Übersicht" };

/** Birthdays within the next days, by Vienna's calendar (not the server's time zone); 29 February counts on the 28th. */
function upcomingBirthdays<M extends { birthday: Date | null }>(members: M[], days = 30) {
  const today = viennaDay();
  const year = today.getUTCFullYear();
  return members
    .filter((m): m is M & { birthday: Date } => !!m.birthday)
    .map((m) => {
      const thisYear = anniversary(m.birthday, year);
      const next = thisYear < today ? anniversary(m.birthday, year + 1) : thisYear;
      return { ...m, next, turns: next.getUTCFullYear() - m.birthday.getUTCFullYear() };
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

  // income and expenses follow the calendar year; only the fees follow the fee year (which may start early)
  const calYear = viennaYear();
  const club = user.club;
  const sumsBy = (where: object) => db.transaction.groupBy({ by: ["type"], where: { clubId, ...where }, _sum: { amount: true } });
  const [license, memberCounts, unpaid, events, allSums, yearSums, members, activity, applications, queries, openAudit, thinShifts] = await Promise.all([
    activeLicense(clubId),
    db.member.groupBy({ by: ["status"], where: { clubId }, _count: true }),
    db.member.aggregate({ where: openFeeWhere(clubId, year), _count: true, _sum: { fee: true } }),
    mods.has("EVENTS") ? db.event.findMany({ where: { clubId, startsAt: { gte: new Date() } }, orderBy: { startsAt: "asc" }, take: 5 }) : [],
    // sums straight from the database instead of loading every booking of the club
    showFinance ? sumsBy({}) : [],
    showFinance ? sumsBy({ date: yearRange(calYear) }) : [],
    db.member.findMany({
      where: { clubId, status: { not: "AUSGETRETEN" }, OR: [{ birthday: { not: null } }, { joinedAt: { not: null } }] },
      select: { id: true, firstName: true, lastName: true, birthday: true, joinedAt: true },
    }),
    db.activity.findMany({
      where: { clubId, action: { not: "login" } },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { user: { select: { name: true } } },
    }),
    hasFeature(club, "BEITRITT") ? db.membershipApplication.count({ where: { clubId } }) : 0,
    showFinance && can(user.role, "finance:write")
      ? db.auditCheck.findMany({ where: { audit: { clubId, completedAt: null }, state: "QUERY", answer: null }, select: { audit: { select: { year: true } } } })
      : [],
    mods.has("FINANZEN") && can(user.role, "audit:write") ? db.audit.findUnique({ where: { clubId_year: { clubId, year: calYear - 1 } } }) : null,
    hasFeature(club, "DIENSTPLAENE") && mods.has("EVENTS") && can(user.role, "events:write")
      ? db.shift.findMany({
          where: { clubId, startsAt: { gt: new Date(), lt: daysFromNow(14) } },
          select: { slots: true, eventId: true, event: { select: { title: true } }, _count: { select: { signups: true } } },
        })
      : [],
  ]);
  const counts = Object.fromEntries(memberCounts.map((c) => [c.status, c._count]));
  const activeMembers = (counts.AKTIV ?? 0) + (counts.PASSIV ?? 0) + (counts.EHRENMITGLIED ?? 0);
  const cents = (sums: typeof allSums, type: "EINNAHME" | "AUSGABE") => Math.round(Number(sums.find((r) => r.type === type)?._sum.amount ?? 0) * 100);
  const cash = (Math.round(Number(club.openingBalance) * 100) + cents(allSums, "EINNAHME") - cents(allSums, "AUSGABE")) / 100;
  const income = cents(yearSums, "EINNAHME") / 100;
  const expense = cents(yearSums, "AUSGABE") / 100;
  const bdays = upcomingBirthdays(members);

  // things waiting for someone on the board
  const todo: { href: string; text: string }[] = [];
  const jubileeMembers = hasFeature(club, "EHRUNGEN") ? members : [];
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
  // the fee year never changes by itself: two weeks into the new year, remind whoever books the fees
  if (mods.has("MITGLIEDER") && can(user.role, "fees:write") && feeYearOverdue(club) && (await db.member.count({ where: feeDueWhere(clubId) })))
    todo.push({ href: "/mitglieder", text: `Beitragsjahr ${year} abschließen: es ist schon ${calYear}, und alle Beiträge zählen noch für ${year}` });
  if (can(user.role, "audit:write") && mods.has("FINANZEN") && !openAudit?.completedAt)
    todo.push({ href: `/pruefung/${calYear - 1}`, text: `Rechnungsprüfung ${calYear - 1} ${openAudit ? "fortsetzen" : "beginnen"}` });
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
              <span className="opacity-75">Einnahmen {calYear} </span>
              <strong>{formatEur(income)}</strong>
            </span>
            <span>
              <span className="opacity-75">Ausgaben {calYear} </span>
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
                  <strong className="font-medium">{a.user?.name ?? "Jemand"}</strong> {activityLabel(a.action)}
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
