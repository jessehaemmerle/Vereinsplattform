import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Plus } from "lucide-react";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDate, viennaDay } from "@/lib/format";
import { LinkButton, buttonClass } from "@/components/ui/button";
import { Badge, EmptyState, PageHeader, Table, Td } from "@/components/ui/misc";

export const metadata = { title: "Inventar" };

export default async function InventoryPage({ searchParams }: { searchParams: Promise<{ q?: string; kategorie?: string; filter?: string }> }) {
  const user = await staff("members:read", "MITGLIEDER");
  const { q = "", kategorie = "", filter = "" } = await searchParams;
  const where: Prisma.InventoryItemWhereInput = { clubId: user.clubId };
  if (kategorie) where.category = kategorie;
  if (filter === "verliehen") where.loans = { some: { returnedAt: null } };
  if (filter === "frei") where.loans = { none: { returnedAt: null } };
  if (q.trim()) {
    const term = q.trim();
    where.OR = [
      { name: { contains: term, mode: "insensitive" } },
      { identifier: { contains: term, mode: "insensitive" } },
      { loans: { some: { returnedAt: null, borrowerName: { contains: term, mode: "insensitive" } } } },
    ];
  }
  const [items, categories, total] = await Promise.all([
    db.inventoryItem.findMany({ where, orderBy: [{ category: "asc" }, { name: "asc" }], include: { loans: { where: { returnedAt: null } } }, take: 500 }),
    db.inventoryItem.findMany({
      where: { clubId: user.clubId, category: { not: null } },
      distinct: ["category"],
      select: { category: true },
      orderBy: { category: "asc" },
    }),
    db.inventoryItem.count({ where: { clubId: user.clubId } }),
  ]);
  const today = viennaDay();
  const canWrite = can(user.role, "members:write");

  return (
    <>
      <PageHeader
        title="Inventar"
        description={`${total} Gegenstände: Instrumente, Trachten, Dressen, Schlüssel und alles, was der Verein verleiht.`}
        actions={
          canWrite && (
            <LinkButton href="/inventar/neu">
              <Plus className="size-4" /> Gegenstand anlegen
            </LinkButton>
          )
        }
      />
      <form className="mb-5 flex flex-col gap-3 sm:flex-row" role="search">
        <input
          name="q"
          defaultValue={q}
          placeholder="Bezeichnung, Nummer oder Person suchen"
          aria-label="Suche"
          className="border-line bg-surface focus:border-loden h-10 flex-1 rounded-md border px-3 focus:outline-none"
        />
        <select name="kategorie" defaultValue={kategorie} aria-label="Kategorie" className="border-line bg-surface h-10 rounded-md border px-3">
          <option value="">Alle Kategorien</option>
          {categories.map((c) => (
            <option key={c.category} value={c.category!}>
              {c.category}
            </option>
          ))}
        </select>
        <select name="filter" defaultValue={filter} aria-label="Status" className="border-line bg-surface h-10 rounded-md border px-3">
          <option value="">Alle</option>
          <option value="verliehen">Verliehen</option>
          <option value="frei">Verfügbar</option>
        </select>
        <button className={buttonClass("secondary")}>Anzeigen</button>
      </form>
      {items.length === 0 ? (
        <EmptyState
          title={total === 0 ? "Noch nichts im Inventar" : "Keine Treffer"}
          action={total === 0 && canWrite ? <LinkButton href="/inventar/neu">Ersten Gegenstand anlegen</LinkButton> : undefined}
        >
          {total === 0 ? "Lege an, was der Verein besitzt und verleiht. Dann siehst du jederzeit, wer was hat." : "Ändere Suche oder Filter."}
        </EmptyState>
      ) : (
        <Table head={["Gegenstand", "Kategorie", "Nummer", "Bei"]}>
          {items.map((item) => {
            const loan = item.loans[0];
            const overdue = loan?.dueAt && loan.dueAt < today;
            return (
              <tr key={item.id}>
                <Td>
                  <Link href={`/inventar/${item.id}`} className="hover:text-loden font-medium hover:underline">
                    {item.name}
                  </Link>
                </Td>
                <Td className="text-muted">{item.category ?? "–"}</Td>
                <Td className="text-muted">{item.identifier ?? "–"}</Td>
                <Td>
                  {loan ? (
                    <span className="flex flex-wrap items-center gap-2">
                      {loan.memberId ? (
                        <Link href={`/mitglieder/${loan.memberId}`} className="hover:underline">
                          {loan.borrowerName}
                        </Link>
                      ) : (
                        loan.borrowerName
                      )}
                      {overdue && <Badge tone="danger">überfällig seit {formatDate(loan.dueAt)}</Badge>}
                    </span>
                  ) : (
                    <Badge tone="ok">verfügbar</Badge>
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
