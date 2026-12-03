import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDate, formatDateTime, formatEur } from "@/lib/format";
import { openTargets } from "@/lib/bank-import";
import { Button } from "@/components/ui/button";
import { Badge, Notice, PageHeader, Table, Td } from "@/components/ui/misc";
import { applyStatement } from "../actions";

export const metadata = { title: "Kontoauszug" };

const STATE = { APPLIED: ["übernommen", "ok"], IGNORED: ["ignoriert", "neutral"] } as const;

export default async function StatementPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await staff("finance:read", "FINANZEN");
  const { id } = await params;
  const statement = await db.bankImport.findFirst({
    where: { id, clubId: user.clubId },
    include: { entries: { orderBy: [{ state: "asc" }, { bookingDate: "asc" }] } },
  });
  if (!statement) notFound();
  const canWrite = can(user.role, "finance:write");
  const open = statement.entries.filter((e) => e.state === "OPEN");
  const done = statement.entries.filter((e) => e.state !== "OPEN");
  const targets = await openTargets(user.club);
  const debitIds = open.flatMap((e) => (e.matchKind === "debit" && e.debitItemId ? [e.debitItemId] : []));
  const debitItems = new Map(
    (debitIds.length
      ? await db.directDebitItem.findMany({
          where: { id: { in: debitIds }, run: { clubId: user.clubId } },
          include: { run: { select: { collectionDate: true } } },
        })
      : []
    ).map((i) => [i.id, i]),
  );
  const categories = (await db.transaction.findMany({ where: { clubId: user.clubId }, distinct: ["category"], select: { category: true } })).map(
    (c) => c.category,
  );
  const suggested = open.filter((e) => e.matchKind).length;

  return (
    <>
      <PageHeader
        title={statement.fileName}
        description={`Importiert am ${formatDateTime(statement.createdAt)}: ${statement.entries.length} neue Zeilen${statement.skipped ? `, ${statement.skipped} schon früher importiert und übersprungen` : ""}.`}
        actions={
          <Link href="/finanzen/kontoauszug" className="text-muted text-sm hover:underline">
            Alle Importe
          </Link>
        }
      />
      {open.length > 0 ? (
        <>
          <div className="mb-4 max-w-3xl">
            <Notice tone="info">
              {suggested} von {open.length} Zahlungen sind schon zugeordnet. Prüfe die Vorschläge und wähle für die übrigen, was passieren soll. „Später“ lässt
              eine Zeile offen.
            </Notice>
          </div>
          <form action={applyStatement.bind(null, statement.id)}>
            <datalist id="tx-categories">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <Table
              head={[
                "Datum",
                "Von / an",
                <span key="a" className="block text-right">
                  Betrag
                </span>,
                "Zuordnung",
              ]}
            >
              {open.map((e) => {
                const debit = e.matchKind === "debit" ? debitItems.get(e.debitItemId ?? "") : undefined;
                const incoming = e.amountCents > 0;
                // a return that is not recorded yet stays open: ignoring it would leave the fee paid
                const settled = e.matchKind === "debit" && (incoming || !!debit?.returnedAt);
                const preset = e.matchKind === "invoice" ? `invoice:${e.invoiceId}` : e.matchKind === "fee" ? `fee:${e.memberId}` : settled ? "ignore" : "";
                return (
                  <tr key={e.id} className={preset ? "bg-ok-soft/40" : undefined}>
                    <Td className="text-muted whitespace-nowrap">{formatDate(e.bookingDate)}</Td>
                    <Td>
                      <input type="hidden" name="entry" value={e.id} />
                      <span className="font-medium">{e.name ?? "–"}</span>
                      {e.text && <span className="text-muted block text-sm">{e.text}</span>}
                      {debit && (
                        <span className="mt-1 block text-sm" data-testid="debit-hint">
                          {e.amountCents > 0
                            ? "Einzug der "
                            : debit.returnedAt
                              ? "Rückgabe aus der "
                              : "Sieht nach einer Rücklastschrift aus. Erfasse sie bei der "}
                          <Link href={`/finanzen/lastschrift/${debit.runId}`} className="text-loden underline">
                            Lastschrift vom {formatDate(debit.run.collectionDate)}
                          </Link>
                          {e.amountCents > 0 || debit.returnedAt ? ": schon im Kassabuch, hier nichts mehr buchen." : ", dann ist sie gebucht."}
                        </span>
                      )}
                    </Td>
                    <Td className={`text-right whitespace-nowrap ${incoming ? "text-ok" : "text-danger"}`}>
                      {incoming ? "+" : "−"}
                      {formatEur(Math.abs(e.amountCents) / 100)}
                    </Td>
                    <Td className="min-w-72">
                      <select
                        name={`c_${e.id}`}
                        defaultValue={preset}
                        disabled={!canWrite}
                        aria-label={`Zuordnung für ${e.name ?? "Zahlung"} ${formatDate(e.bookingDate)}`}
                        className="border-line bg-surface h-9 w-full rounded-md border px-2 text-sm"
                      >
                        <option value="">Später entscheiden</option>
                        <option value="booking">{incoming ? "Als Einnahme buchen" : "Als Ausgabe buchen"}</option>
                        <option value="ignore">Ignorieren (schon erfasst)</option>
                        {incoming && targets.invoices.length > 0 && (
                          <optgroup label="Offene Rechnung bezahlt">
                            {targets.invoices.map((i) => (
                              <option key={i.id} value={`invoice:${i.id}`}>
                                {i.number}, {i.recipientName}, {formatEur(i.grossCents / 100)}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {incoming && targets.fees.length > 0 && (
                          <optgroup label={`Mitgliedsbeitrag ${targets.year}`}>
                            {targets.fees.map((f) => (
                              <option key={f.memberId} value={`fee:${f.memberId}`}>
                                {f.label}, {formatEur(f.amountCents / 100)}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                      <input
                        name={`k_${e.id}`}
                        list="tx-categories"
                        placeholder="Kategorie, falls als Buchung"
                        aria-label="Kategorie"
                        disabled={!canWrite}
                        className="border-line bg-surface mt-1 h-8 w-full rounded-md border px-2 text-xs"
                      />
                    </Td>
                  </tr>
                );
              })}
            </Table>
            {canWrite && (
              <div className="mt-4">
                <Button type="submit">Zuordnungen übernehmen</Button>
              </div>
            )}
          </form>
        </>
      ) : (
        <Notice tone="info">Alle Zeilen dieses Auszugs sind erledigt.</Notice>
      )}
      {done.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-3 font-semibold">Erledigt</h2>
          <Table
            head={[
              "Datum",
              "Von / an",
              <span key="a" className="block text-right">
                Betrag
              </span>,
              "",
            ]}
          >
            {done.map((e) => (
              <tr key={e.id}>
                <Td className="text-muted whitespace-nowrap">{formatDate(e.bookingDate)}</Td>
                <Td>
                  {e.name ?? "–"}
                  {e.text && <span className="text-muted block text-sm">{e.text}</span>}
                </Td>
                <Td className="text-right whitespace-nowrap">{formatEur(e.amountCents / 100)}</Td>
                <Td>
                  <Badge tone={STATE[e.state as "APPLIED" | "IGNORED"][1]}>{STATE[e.state as "APPLIED" | "IGNORED"][0]}</Badge>
                  {e.invoiceId && (
                    <Link href={`/rechnungen/${e.invoiceId}`} className="text-muted ml-2 text-sm hover:underline">
                      Rechnung
                    </Link>
                  )}
                  {e.memberId && (
                    <Link href={`/mitglieder/${e.memberId}`} className="text-muted ml-2 text-sm hover:underline">
                      Mitglied
                    </Link>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        </div>
      )}
    </>
  );
}
