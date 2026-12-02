import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDate, formatDateTime, formatEur } from "@/lib/format";
import { formatIban } from "@/lib/sepa";
import { buttonClass } from "@/components/ui/button";
import { Badge, Notice, PageHeader, Table, Td } from "@/components/ui/misc";
import { ActionButton } from "@/components/ui/confirm-form";
import { bookDirectDebit, deleteDirectDebit, returnDirectDebitItem } from "../actions";

export const metadata = { title: "Lastschrift" };

export default async function DirectDebitRunPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await staff("finance:read", "FINANZEN");
  const { id } = await params;
  const run = await db.directDebitRun.findFirst({ where: { id, clubId: user.clubId }, include: { items: { orderBy: { name: "asc" } } } });
  if (!run) notFound();
  const canWrite = can(user.role, "finance:write");
  const booked = run.status === "BOOKED";
  const returned = run.items.filter((i) => i.returnedAt);

  return (
    <>
      <PageHeader
        title={`Lastschrift: Einzug am ${formatDate(run.collectionDate)}`}
        description={`Beitrag ${run.feeYear}, ${run.count} Einzüge, ${formatEur(run.totalCents / 100)}${booked ? `, verbucht am ${formatDateTime(run.bookedAt)}` : ""}`}
        actions={
          <>
            <a href={`/api/finanzen/lastschrift/${run.id}`} className={buttonClass(booked ? "secondary" : "primary")}>
              <Download className="size-4" /> SEPA-Datei (XML)
            </a>
            {canWrite && !booked && (
              <>
                <ActionButton
                  action={bookDirectDebit}
                  fields={{ id: run.id }}
                  variant="secondary"
                  size="md"
                  confirm="Hat die Bank eingezogen? Dann gelten alle Beiträge als bezahlt und werden ins Kassabuch gebucht."
                >
                  Als eingezogen verbuchen
                </ActionButton>
                <ActionButton
                  action={deleteDirectDebit}
                  fields={{ id: run.id }}
                  variant="ghost"
                  size="md"
                  confirm="Lastschrift löschen? Nur, wenn die Datei nicht bei der Bank ist."
                >
                  Löschen
                </ActionButton>
              </>
            )}
          </>
        }
      />
      <div className="mb-5 max-w-3xl">
        <Notice tone="info">
          {booked
            ? "Kommt ein Einzug zurück (Rücklastschrift), markiere ihn unten. Das Kassabuch bekommt eine Gegenbuchung, und der Beitrag ist wieder offen."
            : "So geht es weiter: Datei herunterladen, im Online-Banking unter „Lastschrift/SEPA-Datei hochladen“ übergeben. Nach dem Einzugstag hier verbuchen."}
        </Notice>
      </div>
      <Table
        head={[
          "Name",
          "IBAN",
          "Mandat",
          "Art",
          <span key="a" className="block text-right">
            Betrag
          </span>,
          "",
        ]}
      >
        {run.items.map((i) => (
          <tr key={i.id} className={i.returnedAt ? "opacity-60" : undefined}>
            <Td>
              {i.memberId ? (
                <Link href={`/mitglieder/${i.memberId}`} className="font-medium hover:underline">
                  {i.name}
                </Link>
              ) : (
                i.name
              )}
              {i.returnedAt && <Badge tone="danger">zurückgebucht</Badge>}
            </Td>
            <Td className="text-muted font-mono text-xs">{formatIban(i.iban)}</Td>
            <Td className="text-muted text-xs">{i.mandateRef}</Td>
            <Td className="text-muted text-sm">{i.sequence === "FRST" ? "Erstlastschrift" : "Folgelastschrift"}</Td>
            <Td className="text-right whitespace-nowrap">{formatEur(i.amountCents / 100)}</Td>
            <Td className="text-right">
              {canWrite && !i.returnedAt && (
                <ActionButton
                  action={returnDirectDebitItem}
                  fields={{ id: i.id }}
                  variant="ghost"
                  confirm={
                    booked
                      ? `Rücklastschrift für ${i.name} erfassen? Das Kassabuch bekommt eine Gegenbuchung, der Beitrag wird wieder offen.`
                      : `${i.name} aus der Lastschrift entfernen?`
                  }
                >
                  {booked ? "Rücklastschrift" : "Entfernen"}
                </ActionButton>
              )}
            </Td>
          </tr>
        ))}
      </Table>
      {returned.length > 0 && <p className="text-muted mt-3 text-sm">{returned.length} Rücklastschriften.</p>}
    </>
  );
}
