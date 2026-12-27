import Link from "next/link";
import type { MemberStatus, Prisma } from "@prisma/client";
import { Award, Download, Inbox, Plus, Tags, Upload, UsersRound } from "lucide-react";
import { db } from "@/lib/db";
import { currentFeeYear, earliestFeeDate, openFeeWhere } from "@/lib/fee-year";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDate, formatEur, toDateInput, viennaDay } from "@/lib/format";
import { LinkButton, buttonClass } from "@/components/ui/button";
import { Badge, EmptyState, PageHeader, Table, Td } from "@/components/ui/misc";
import { ActionButton } from "@/components/ui/confirm-form";
import { STATUS_LABELS, STATUS_TONES } from "./schema";
import { FeeYearPanel } from "@/components/members/fee-year-panel";
import { toggleFee } from "./actions";
import { BookingDateField } from "@/components/members/fee-pay";
import { hasFeature } from "@/lib/features";
import { groupOptions, inGroups } from "@/lib/groups";

export const metadata = { title: "Mitglieder" };

/** The list shows this many members at most; a notice says so when more match. */
const LIST_LIMIT = 500;

const FILTERS: { value: string; label: string }[] = [
  { value: "", label: "Alle außer Ausgetretene" },
  { value: "AKTIV", label: "Aktiv" },
  { value: "PASSIV", label: "Passiv" },
  { value: "EHRENMITGLIED", label: "Ehrenmitglieder" },
  { value: "AUSGETRETEN", label: "Ausgetreten" },
  { value: "offen", label: "Beitrag offen" },
];

export default async function MembersPage({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; gruppe?: string; datum?: string }> }) {
  const user = await staff("members:read", "MITGLIEDER");
  const { q = "", status = "", gruppe = "", datum = "" } = await searchParams;
  // the day payments booked from this list are dated: today unless the board chose an earlier one (checked again when booking)
  const today = toDateInput(viennaDay());
  const bookingDate = /^\d{4}-\d{2}-\d{2}$/.test(datum) && datum <= today ? datum : today;
  const groups = await groupOptions(user.club);
  const year = currentFeeYear(user.club);

  const where: Prisma.MemberWhereInput = { clubId: user.clubId };
  if (status === "offen") Object.assign(where, openFeeWhere(user.clubId, year));
  else if (status) where.status = status as MemberStatus;
  else where.status = { not: "AUSGETRETEN" };
  if (q.trim()) {
    const term = q.trim();
    where.AND = [
      {
        OR: [
          { firstName: { contains: term, mode: "insensitive" } },
          { lastName: { contains: term, mode: "insensitive" } },
          { email: { contains: term, mode: "insensitive" } },
          { city: { contains: term, mode: "insensitive" } },
        ],
      },
    ];
  }

  if (gruppe) Object.assign(where, await inGroups(user.club, [gruppe]));
  const [members, total, applications] = await Promise.all([
    db.member.findMany({ where, orderBy: [{ lastName: "asc" }, { firstName: "asc" }], take: LIST_LIMIT }),
    db.member.count({ where: { clubId: user.clubId } }),
    hasFeature(user.club, "BEITRITT") ? db.membershipApplication.count({ where: { clubId: user.clubId } }) : 0,
  ]);
  const canWrite = can(user.role, "members:write");
  const canFees = can(user.role, "fees:write");
  const back = `/mitglieder?${new URLSearchParams({ q, status, gruppe, ...(bookingDate === today ? {} : { datum: bookingDate }) }).toString()}`;
  const anyOpen = canFees && members.some((m) => Number(m.fee) > 0 && m.status !== "AUSGETRETEN" && m.feePaidYear !== year);

  return (
    <>
      <PageHeader
        title="Mitglieder"
        description={`${total} Mitglieder insgesamt. Beitragsstatus bezieht sich auf ${year}.`}
        actions={
          <>
            {hasFeature(user.club, "BEITRITT") && (
              <LinkButton href="/mitglieder/antraege" variant={applications ? "primary" : "secondary"}>
                <Inbox className="size-4" /> Anträge{applications ? ` (${applications})` : ""}
              </LinkButton>
            )}
            {hasFeature(user.club, "GRUPPEN") && (
              <LinkButton href="/mitglieder/gruppen" variant="secondary">
                <UsersRound className="size-4" /> Gruppen
              </LinkButton>
            )}
            {hasFeature(user.club, "EHRUNGEN") && (
              <LinkButton href="/mitglieder/jubilaeen" variant="secondary">
                <Award className="size-4" /> Jubiläen
              </LinkButton>
            )}
            <LinkButton href="/mitglieder/beitragskategorien" variant="secondary">
              <Tags className="size-4" /> Beitragskategorien
            </LinkButton>
            <a href="/api/mitglieder/export" className={buttonClass("secondary")}>
              <Download className="size-4" /> CSV
            </a>
            {canWrite && (
              <>
                <LinkButton href="/mitglieder/import" variant="secondary">
                  <Upload className="size-4" /> Importieren
                </LinkButton>
                <LinkButton href="/mitglieder/neu">
                  <Plus className="size-4" /> Mitglied anlegen
                </LinkButton>
              </>
            )}
          </>
        }
      />

      <FeeYearPanel user={user} back={back} />

      <form className="mb-5 flex flex-col gap-3 sm:flex-row" role="search">
        <input
          name="q"
          defaultValue={q}
          placeholder="Name, E-Mail oder Ort suchen"
          aria-label="Suche"
          className="border-line bg-surface focus:border-loden h-10 flex-1 rounded-md border px-3 focus:outline-none"
        />
        <select name="status" defaultValue={status} aria-label="Filter" className="border-line bg-surface h-10 rounded-md border px-3">
          {FILTERS.map((f) => (
            <option key={f.value} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>
        {groups.length > 0 && (
          <select name="gruppe" defaultValue={gruppe} aria-label="Gruppe" className="border-line bg-surface h-10 rounded-md border px-3">
            <option value="">Alle Gruppen</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
        {bookingDate !== today && <input type="hidden" name="datum" value={bookingDate} />}
        <button className={buttonClass("secondary")}>Anzeigen</button>
      </form>

      {anyOpen && <BookingDateField value={bookingDate} today={today} earliest={toDateInput(earliestFeeDate(year))} keep={{ q, status, gruppe }} />}

      {members.length === LIST_LIMIT && (
        <p className="border-brass/40 bg-brass-soft mb-4 rounded-md border px-4 py-3 text-sm" role="status">
          Es werden die ersten {LIST_LIMIT} Mitglieder angezeigt. Nutze Suche oder Filter, um die übrigen zu finden – der CSV-Export enthält alle.
        </p>
      )}
      {members.length === 0 ? (
        <EmptyState
          title={total === 0 ? "Noch keine Mitglieder" : "Keine Treffer"}
          action={
            total === 0 && canWrite ? (
              <LinkButton href="/mitglieder/import" variant="secondary">
                CSV-Datei importieren
              </LinkButton>
            ) : undefined
          }
        >
          {total === 0 ? "Lege das erste Mitglied an oder importiere deine bestehende Liste als CSV." : "Ändere Suche oder Filter."}
        </EmptyState>
      ) : (
        <Table head={["Name", "Kontakt", "Status", "Funktion", "Beitrag", ""]}>
          {members.map((m) => {
            const paid = m.feePaidYear === year;
            return (
              <tr key={m.id} className="hover:bg-paper/60">
                <Td>
                  <Link href={`/mitglieder/${m.id}`} className="hover:text-loden font-medium hover:underline">
                    {m.lastName} {m.firstName}
                  </Link>
                </Td>
                <Td className="text-muted">
                  <div>{m.email}</div>
                  {m.phone && <div>{m.phone}</div>}
                </Td>
                <Td>
                  <Badge tone={STATUS_TONES[m.status]}>{STATUS_LABELS[m.status]}</Badge>
                </Td>
                <Td className="text-muted">{m.function ?? "–"}</Td>
                <Td>
                  {Number(m.fee) === 0 ? (
                    <span className="text-muted">beitragsfrei</span>
                  ) : (
                    <span className="flex items-center gap-2">
                      {formatEur(m.fee)} <Badge tone={paid ? "ok" : "warn"}>{paid ? "bezahlt" : "offen"}</Badge>
                    </span>
                  )}
                </Td>
                <Td className="text-right">
                  {canFees && Number(m.fee) > 0 && m.status !== "AUSGETRETEN" && (
                    <ActionButton
                      action={toggleFee}
                      fields={{ id: m.id, back, want: paid ? "revert" : "pay", ...(paid ? {} : { date: bookingDate }) }}
                      variant={paid ? "ghost" : "secondary"}
                      confirm={paid ? "Zahlung zurücknehmen? Die automatische Buchung wird gelöscht." : undefined}
                    >
                      {paid
                        ? "Zurücknehmen"
                        : bookingDate === today
                          ? "Zahlung buchen"
                          : `Zahlung buchen (${formatDate(new Date(`${bookingDate}T00:00:00Z`))})`}
                    </ActionButton>
                  )}
                </Td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}
