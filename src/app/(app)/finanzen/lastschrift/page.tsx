import Link from "next/link";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDate, formatEur, toDateInput } from "@/lib/format";
import { currentFeeYear } from "@/lib/fee-year";
import { debitCandidates, earliestCollectionDate, missingCreditorData } from "@/lib/direct-debit";
import { formatIban } from "@/lib/sepa";
import { Button } from "@/components/ui/button";
import { Badge, EmptyState, Notice, PageHeader, Panel, Table, Td } from "@/components/ui/misc";
import { RowCheckbox, SelectAll } from "@/components/invoices/billing-run";
import { runDirectDebit } from "./actions";

export const metadata = { title: "Lastschrift" };

export default async function DirectDebitPage({ searchParams }: { searchParams: Promise<{ jahr?: string }> }) {
  const user = await staff("finance:read", "FINANZEN");
  const current = currentFeeYear(user.club);
  const parsed = Number((await searchParams).jahr);
  const year = Number.isInteger(parsed) && parsed >= current - 2 && parsed <= current + 1 ? parsed : current;
  const canWrite = can(user.role, "finance:write") && user.club.modules.includes("MITGLIEDER");
  const [candidates, runs, withoutMandate] = await Promise.all([
    debitCandidates(user.clubId, year),
    db.directDebitRun.findMany({ where: { clubId: user.clubId }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.member.count({ where: { clubId: user.clubId, status: { not: "AUSGETRETEN" }, fee: { gt: 0 }, sepaMandateRef: null } }),
  ]);
  const missing = missingCreditorData(user.club);
  const sum = candidates.reduce((a, c) => a + c.amountCents, 0);

  return (
    <>
      <PageHeader
        title={`Lastschrift ${year}`}
        description="Beiträge per SEPA-Lastschrift einziehen: Datei erstellen, bei der Bank hochladen, nach dem Einzug verbuchen."
      />
      {missing.length > 0 && (
        <div className="mb-4">
          <Notice tone="warn">
            Für Lastschriften fehlen noch: {missing.join(", ")}. Eintragen unter{" "}
            <Link href="/rechnungen/einstellungen" className="underline">
              Rechnungen → Einstellungen
            </Link>
            .
          </Notice>
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-1 text-sm">
        {[current - 1, current, current + 1].map((y) => (
          <Link
            key={y}
            href={`/finanzen/lastschrift?jahr=${y}`}
            className={`rounded-md px-3 py-1.5 ${y === year ? "bg-loden-soft text-loden font-medium" : "text-muted hover:text-ink"}`}
          >
            {y}
          </Link>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div>
          {candidates.length === 0 ? (
            <EmptyState title="Niemand zum Einziehen">
              Hier erscheinen Mitglieder mit Lastschrift-Mandat und offenem Beitrag {year}, die noch in keiner Datei sind.
              {withoutMandate > 0 && ` ${withoutMandate} Mitglieder mit Beitrag haben noch kein Mandat.`}
            </EmptyState>
          ) : (
            <form action={runDirectDebit}>
              <input type="hidden" name="year" value={year} />
              <Table
                head={[
                  canWrite ? <SelectAll key="all" /> : "",
                  "Mitglied",
                  "Konto",
                  "Mandat",
                  <span key="a" className="block text-right">
                    Betrag
                  </span>,
                ]}
              >
                {candidates.map(({ member, invoice, amountCents }) => (
                  <tr key={member.id}>
                    <Td className="w-8">{canWrite && <RowCheckbox value={member.id} label={`${member.firstName} ${member.lastName} auswählen`} />}</Td>
                    <Td>
                      <Link href={`/mitglieder/${member.id}`} className="font-medium hover:underline">
                        {member.lastName} {member.firstName}
                      </Link>
                      {invoice && <span className="text-muted block text-xs">Rechnung {invoice.number}</span>}
                    </Td>
                    <Td className="text-muted font-mono text-xs">{formatIban(member.sepaIban!)}</Td>
                    <Td className="text-muted text-sm">
                      {formatDate(member.sepaMandateDate)}
                      {member.sepaMandateOnline && <Badge>online</Badge>}
                    </Td>
                    <Td className="text-right whitespace-nowrap">{formatEur(amountCents / 100)}</Td>
                  </tr>
                ))}
              </Table>
              {canWrite && (
                <div className="border-line bg-surface mt-4 flex flex-wrap items-end gap-4 rounded-lg border p-4">
                  <label className="text-sm">
                    <span className="text-muted mb-1 block">Einzug am</span>
                    <input
                      type="date"
                      name="collectionDate"
                      required
                      min={toDateInput(earliestCollectionDate())}
                      defaultValue={toDateInput(new Date(earliestCollectionDate().getTime() + 5 * 86_400_000))}
                      className="border-line bg-paper h-10 rounded-md border px-3"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="notify" defaultChecked className="size-4 accent-[var(--loden)]" />
                    Mitglieder vorab per E-Mail informieren
                  </label>
                  <Button type="submit" disabled={missing.length > 0}>
                    Lastschrift erstellen ({formatEur(sum / 100)})
                  </Button>
                </div>
              )}
            </form>
          )}
        </div>
        <Panel title="Bisherige Lastschriften">
          {runs.length === 0 ? (
            <p className="text-muted text-sm">Noch keine.</p>
          ) : (
            <ul className="divide-line divide-y text-sm">
              {runs.map((r) => (
                <li key={r.id} className="py-2">
                  <Link href={`/finanzen/lastschrift/${r.id}`} className="font-medium hover:underline">
                    Einzug {formatDate(r.collectionDate)}
                  </Link>
                  <span className="text-muted block">
                    {r.count} × Beitrag {r.feeYear}, {formatEur(r.totalCents / 100)}{" "}
                    <Badge tone={r.status === "BOOKED" ? "ok" : "warn"}>{r.status === "BOOKED" ? "verbucht" : "offen"}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
