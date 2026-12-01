import Link from "next/link";
import { Cake, Medal } from "lucide-react";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDate, viennaYear } from "@/lib/format";
import { jubileeLabel, jubileesInYear } from "@/lib/jubilees";
import { ActionButton } from "@/components/ui/confirm-form";
import { EmptyState, PageHeader, Table, Td } from "@/components/ui/misc";
import { recordJubilee } from "../ehrungen-actions";

export const metadata = { title: "Jubiläen" };

export default async function JubileesPage({ searchParams }: { searchParams: Promise<{ jahr?: string }> }) {
  const user = await staff("members:read", "MITGLIEDER", "EHRUNGEN");
  const thisYear = viennaYear();
  const requested = Number((await searchParams).jahr);
  const year = Number.isInteger(requested) && requested > 1900 && requested < 2200 ? requested : thisYear;
  const members = await db.member.findMany({
    where: { clubId: user.clubId, status: { not: "AUSGETRETEN" }, OR: [{ birthday: { not: null } }, { joinedAt: { not: null } }] },
    select: { id: true, firstName: true, lastName: true, birthday: true, joinedAt: true, honors: { select: { title: true, awardedOn: true } } },
  });
  const list = jubileesInYear(members, year);
  const canWrite = can(user.role, "members:write");

  return (
    <>
      <PageHeader
        title={`Jubiläen ${year}`}
        description="Runde Geburtstage und Mitgliedsjubiläen, etwa für die Ehrungen bei der Generalversammlung. Grundlage sind Geburtstag und Eintrittsdatum."
        actions={
          <div className="flex gap-2 text-sm">
            {[year - 1, year + 1].map((y) => (
              <Link key={y} href={`/mitglieder/jubilaeen?jahr=${y}`} className="border-line hover:border-loden rounded-md border px-3 py-1.5">
                {y}
              </Link>
            ))}
          </div>
        }
      />
      {list.length === 0 ? (
        <EmptyState title={`Keine Jubiläen ${year}`}>Ohne Geburtstag oder Eintrittsdatum bei den Mitgliedern lassen sich keine Jubiläen berechnen.</EmptyState>
      ) : (
        <Table head={["Datum", "Mitglied", "Anlass", "Ehrungen", ""]}>
          {list.map((j) => {
            const label = jubileeLabel(j);
            const done = j.member.honors.some((h) => h.title === label);
            return (
              <tr key={`${j.member.id}-${j.kind}`} data-testid="jubilee-row">
                <Td className="text-muted whitespace-nowrap">{formatDate(j.date)}</Td>
                <Td>
                  <Link href={`/mitglieder/${j.member.id}`} className="hover:text-loden font-medium hover:underline">
                    {j.member.lastName} {j.member.firstName}
                  </Link>
                </Td>
                <Td>
                  <span className="flex items-center gap-2">
                    {j.kind === "birthday" ? <Cake className="text-brass size-4" /> : <Medal className="text-loden size-4" />}
                    {label}
                  </span>
                </Td>
                <Td className="text-muted text-sm">{j.member.honors.map((h) => h.title).join(", ") || "–"}</Td>
                <Td className="text-right">
                  {canWrite && j.kind === "membership" && !done && (
                    <ActionButton action={recordJubilee} fields={{ memberId: j.member.id, title: label }}>
                      Als Ehrung eintragen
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
