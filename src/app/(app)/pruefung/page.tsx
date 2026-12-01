import Link from "next/link";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { viennaYear, formatDate } from "@/lib/format";
import { Badge, PageHeader, Table, Td } from "@/components/ui/misc";

export const metadata = { title: "Rechnungsprüfung" };

export default async function AuditListPage() {
  const user = await staff("finance:read", "FINANZEN");
  const [dates, audits] = await Promise.all([
    db.transaction.findMany({ where: { clubId: user.clubId }, select: { date: true }, distinct: ["date"] }),
    db.audit.findMany({ where: { clubId: user.clubId }, include: { checks: { select: { state: true, answer: true } } } }),
  ]);
  const thisYear = viennaYear();
  const years = [...new Set([thisYear - 1, ...dates.map((d) => d.date.getUTCFullYear()), ...audits.map((a) => a.year)])]
    .filter((y) => y <= thisYear)
    .sort((a, b) => b - a);
  const byYear = new Map(audits.map((a) => [a.year, a]));

  return (
    <>
      <PageHeader
        title="Rechnungsprüfung"
        description="Die Rechnungsprüfer prüfen nach Ende des Rechnungsjahres Kassabuch und Belege, stellen Rückfragen und berichten der Generalversammlung (§ 21 Vereinsgesetz)."
      />
      <Table head={["Jahr", "Stand", "Abgeschlossen"]}>
        {years.map((year) => {
          const audit = byYear.get(year);
          const open = audit?.checks.filter((c) => c.state === "QUERY" && !c.answer).length ?? 0;
          return (
            <tr key={year}>
              <Td>
                <Link href={`/pruefung/${year}`} className="text-loden font-medium hover:underline">
                  Rechnungsjahr {year}
                </Link>
              </Td>
              <Td>
                {audit?.completedAt ? (
                  <Badge tone="ok">abgeschlossen</Badge>
                ) : audit && audit.checks.length ? (
                  <span className="flex flex-wrap gap-2">
                    <Badge tone="loden">{audit.checks.filter((c) => c.state === "OK").length} geprüft</Badge>
                    {open > 0 && <Badge tone="warn">{open} Rückfragen offen</Badge>}
                  </span>
                ) : year === thisYear ? (
                  <span className="text-muted">laufendes Jahr</span>
                ) : (
                  <span className="text-muted">noch nicht begonnen</span>
                )}
              </Td>
              <Td className="text-muted">{audit?.completedAt ? formatDate(audit.completedAt) : "–"}</Td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
