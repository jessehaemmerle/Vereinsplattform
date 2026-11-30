import { staff } from "@/lib/guard";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { formatEur } from "@/lib/format";
import { EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { ActionButton } from "@/components/ui/confirm-form";
import { LinkButton } from "@/components/ui/button";
import { CategoryForm } from "./category-form";
import { deleteFeeCategory, saveFeeCategory } from "./actions";

export const metadata = { title: "Beitragskategorien" };

export default async function FeeCategoriesPage() {
  const user = await staff("members:read", "MITGLIEDER");
  const canWrite = can(user.role, "fees:write");
  const [categories, individual] = await Promise.all([
    db.feeCategory.findMany({
      where: { clubId: user.clubId },
      orderBy: [{ sortOrder: "asc" }, { amount: "desc" }, { name: "asc" }],
      include: { _count: { select: { members: { where: { status: { not: "AUSGETRETEN" } } } } } },
    }),
    db.member.count({ where: { clubId: user.clubId, feeCategoryId: null, status: { not: "AUSGETRETEN" } } }),
  ]);

  return (
    <>
      <PageHeader
        title="Beitragskategorien"
        description="Feste Beiträge für Gruppen wie Erwachsene, Jugend oder Familie. Ändert sich der Betrag einer Kategorie, zahlen alle ihre Mitglieder ab sofort den neuen Betrag."
        actions={
          <LinkButton href="/mitglieder" variant="secondary">
            Zu den Mitgliedern
          </LinkButton>
        }
      />
      <div className="max-w-3xl space-y-6">
        {categories.length === 0 ? (
          <EmptyState title="Noch keine Kategorien">Ohne Kategorie trägst du den Beitrag bei jedem Mitglied einzeln ein. Das geht weiterhin.</EmptyState>
        ) : (
          <div className="space-y-4">
            {categories.map((c) => (
              <Panel
                key={c.id}
                title={`${c.name} · ${formatEur(c.amount)}`}
                actions={
                  <span className="text-muted flex items-center gap-3 text-sm">
                    {c._count.members} {c._count.members === 1 ? "Mitglied" : "Mitglieder"}
                    {canWrite && (
                      <ActionButton
                        action={deleteFeeCategory}
                        fields={{ id: c.id }}
                        variant="ghost"
                        confirm={`Kategorie „${c.name}“ löschen? Die Mitglieder behalten ihren bisherigen Beitrag.`}
                      >
                        Löschen
                      </ActionButton>
                    )}
                  </span>
                }
              >
                {canWrite ? (
                  <CategoryForm action={saveFeeCategory.bind(null, c.id)} category={{ name: c.name, amount: c.amount.toString() }} />
                ) : (
                  <p className="text-muted text-sm">Ändern dürfen Vereins-Admin und Kassier.</p>
                )}
              </Panel>
            ))}
            <p className="text-muted text-sm">{individual} Mitglieder ohne Kategorie (individueller Beitrag).</p>
          </div>
        )}
        {canWrite && (
          <Panel title="Neue Kategorie">
            <CategoryForm action={saveFeeCategory.bind(null, null)} />
          </Panel>
        )}
      </div>
    </>
  );
}
