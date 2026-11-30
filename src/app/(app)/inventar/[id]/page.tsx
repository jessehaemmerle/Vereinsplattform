import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDate, formatEur, toDateInput, viennaDay } from "@/lib/format";
import { Badge, Dl, PageHeader, Panel } from "@/components/ui/misc";
import { ActionButton } from "@/components/ui/confirm-form";
import { ItemForm, LendForm } from "../forms";
import { deleteItem, lendItem, returnLoan, saveItem } from "../actions";

export const metadata = { title: "Inventar" };

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await staff("members:read", "MITGLIEDER");
  const { id } = await params;
  const item = await db.inventoryItem.findFirst({ where: { id, clubId: user.clubId }, include: { loans: { orderBy: { lentAt: "desc" } } } });
  if (!item) notFound();
  const canWrite = can(user.role, "members:write");
  const open = item.loans.find((l) => !l.returnedAt);
  const today = viennaDay();
  const [members, categories] = canWrite
    ? await Promise.all([
        db.member.findMany({
          where: { clubId: user.clubId, status: { not: "AUSGETRETEN" } },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
          select: { id: true, firstName: true, lastName: true },
        }),
        db.inventoryItem.findMany({ where: { clubId: user.clubId, category: { not: null } }, distinct: ["category"], select: { category: true } }),
      ])
    : [[], []];

  return (
    <>
      <PageHeader
        title={item.name}
        description={[item.category, item.identifier && `Nr. ${item.identifier}`].filter(Boolean).join(", ") || undefined}
        actions={
          canWrite && (
            <ActionButton action={deleteItem} fields={{ id: item.id }} variant="danger" size="md" confirm={`„${item.name}“ samt Verleih-Verlauf löschen?`}>
              Löschen
            </ActionButton>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          <Panel title="Verleih">
            {open ? (
              <div className="space-y-3" data-testid="current-loan">
                <p>
                  Bei{" "}
                  {open.memberId ? (
                    <Link href={`/mitglieder/${open.memberId}`} className="font-medium hover:underline">
                      {open.borrowerName}
                    </Link>
                  ) : (
                    <strong>{open.borrowerName}</strong>
                  )}{" "}
                  seit {formatDate(open.lentAt)}
                  {open.dueAt && <>, Rückgabe bis {formatDate(open.dueAt)}</>}
                  {open.dueAt && open.dueAt < today && (
                    <>
                      {" "}
                      <Badge tone="danger">überfällig</Badge>
                    </>
                  )}
                </p>
                {open.notes && <p className="text-muted text-sm">{open.notes}</p>}
                {canWrite && (
                  <ActionButton action={returnLoan} fields={{ id: open.id, back: `/inventar/${item.id}` }} size="md">
                    Als zurückgegeben markieren
                  </ActionButton>
                )}
              </div>
            ) : canWrite ? (
              <LendForm
                action={lendItem.bind(null, item.id)}
                members={members.map((m) => ({ id: m.id, name: `${m.lastName} ${m.firstName}` }))}
                today={toDateInput(today)}
              />
            ) : (
              <Badge tone="ok">verfügbar</Badge>
            )}
          </Panel>
          {canWrite && (
            <Panel title="Daten ändern">
              <ItemForm
                action={saveItem.bind(null, item.id)}
                item={{ ...item, value: item.value ? item.value.toFixed(2).replace(".", ",") : "" }}
                categories={categories.map((c) => c.category!)}
                cancelHref="/inventar"
              />
            </Panel>
          )}
        </div>
        <div className="space-y-6">
          <Panel title="Angaben">
            <Dl
              items={[
                ["Zustand", item.condition],
                ["Wert", item.value ? formatEur(item.value) : null],
                ["Lagerort", item.location],
              ]}
            />
            {item.notes && <p className="text-muted mt-4 text-sm whitespace-pre-wrap">{item.notes}</p>}
          </Panel>
          <Panel title="Verlauf">
            {item.loans.length === 0 ? (
              <p className="text-muted text-sm">Noch nie verliehen.</p>
            ) : (
              <ul className="divide-line divide-y text-sm">
                {item.loans.map((l) => (
                  <li key={l.id} className="py-2">
                    <p className="font-medium">{l.borrowerName}</p>
                    <p className="text-muted">
                      {formatDate(l.lentAt)} – {l.returnedAt ? formatDate(l.returnedAt) : "jetzt"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
