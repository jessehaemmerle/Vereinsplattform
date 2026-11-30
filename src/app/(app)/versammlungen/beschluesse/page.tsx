import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { formatDate } from "@/lib/format";
import { RESULT_LABELS, RESULT_TONES } from "@/lib/meetings";
import { buttonClass } from "@/components/ui/button";
import { Badge, EmptyState, PageHeader, Table, Td } from "@/components/ui/misc";

export const metadata = { title: "Beschlusssammlung" };

export default async function ResolutionsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await staff("notes:read", "NOTIZEN");
  const q = ((await searchParams).q ?? "").trim();
  const where: Prisma.ResolutionWhereInput = { clubId: user.clubId };
  if (q) where.text = { contains: q, mode: "insensitive" };
  const resolutions = await db.resolution.findMany({
    where,
    include: { meeting: { select: { id: true, title: true, startsAt: true } } },
    orderBy: [{ meeting: { startsAt: "desc" } }, { position: "asc" }],
    take: 500,
  });
  return (
    <>
      <PageHeader title="Beschlusssammlung" description="Alle Beschlüsse aus Versammlungen und Sitzungen, neueste zuerst." />
      <form className="mb-5 flex gap-3" role="search">
        <input
          name="q"
          defaultValue={q}
          placeholder="Beschlüsse durchsuchen, z. B. Mitgliedsbeitrag"
          aria-label="Suche"
          className="border-line bg-surface focus:border-loden h-10 flex-1 rounded-md border px-3 focus:outline-none"
        />
        <button className={buttonClass("secondary")}>Suchen</button>
      </form>
      {resolutions.length === 0 ? (
        <EmptyState title={q ? "Keine Treffer" : "Noch keine Beschlüsse"} />
      ) : (
        <Table head={["Datum", "Beschluss", "Ergebnis"]}>
          {resolutions.map((r) => (
            <tr key={r.id}>
              <Td className="text-muted whitespace-nowrap">
                <Link href={`/versammlungen/${r.meeting.id}`} className="hover:underline">
                  {formatDate(r.meeting.startsAt)}
                </Link>
                <span className="block text-xs">{r.meeting.title}</span>
              </Td>
              <Td className="whitespace-pre-wrap">{r.text}</Td>
              <Td>
                <Badge tone={RESULT_TONES[r.result]}>{RESULT_LABELS[r.result]}</Badge>
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
