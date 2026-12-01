import Link from "next/link";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { EmptyState, PageHeader, Panel, Table, Td } from "@/components/ui/misc";
import { GroupForm } from "./group-form";
import { saveGroup } from "./actions";

export const metadata = { title: "Gruppen" };

export default async function GroupsPage() {
  const user = await staff("members:read", "MITGLIEDER", "GRUPPEN");
  const groups = await db.group.findMany({
    where: { clubId: user.clubId },
    orderBy: { name: "asc" },
    include: { _count: { select: { members: true, events: true } }, members: { where: { leader: true }, include: { member: true } } },
  });
  const canWrite = can(user.role, "members:write");
  return (
    <>
      <PageHeader
        title="Gruppen"
        description="Abteilungen, Mannschaften oder Register. Termine können für eine Gruppe gelten, Rundschreiben an Gruppen gehen."
        actions={
          <Link href="/mitglieder" className="text-muted text-sm hover:underline">
            Zurück zu den Mitgliedern
          </Link>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        {groups.length === 0 ? (
          <EmptyState title="Noch keine Gruppen">Lege rechts die erste Gruppe an.</EmptyState>
        ) : (
          <Table head={["Gruppe", "Leitung", "Mitglieder", "Termine"]}>
            {groups.map((g) => (
              <tr key={g.id}>
                <Td>
                  <Link href={`/mitglieder/gruppen/${g.id}`} className="text-loden font-medium hover:underline">
                    {g.name}
                  </Link>
                  {g.description && <span className="text-muted block text-xs">{g.description}</span>}
                </Td>
                <Td className="text-muted">{g.members.map((m) => `${m.member.firstName} ${m.member.lastName}`).join(", ") || "–"}</Td>
                <Td>{g._count.members}</Td>
                <Td>{g._count.events}</Td>
              </tr>
            ))}
          </Table>
        )}
        {canWrite && (
          <Panel title="Neue Gruppe">
            <GroupForm action={saveGroup.bind(null, null)} />
          </Panel>
        )}
      </div>
    </>
  );
}
