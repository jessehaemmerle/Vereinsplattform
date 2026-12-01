import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail, Users } from "lucide-react";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { LinkButton, Button } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/confirm-form";
import { PageHeader, Panel } from "@/components/ui/misc";
import { STATUS_LABELS } from "../../schema";
import { GroupForm } from "../group-form";
import { deleteGroup, saveGroup, saveGroupMembers } from "../actions";

export const metadata = { title: "Gruppe" };

export default async function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await staff("members:read", "MITGLIEDER", "GRUPPEN");
  const { id } = await params;
  const group = await db.group.findFirst({ where: { id, clubId: user.clubId }, include: { members: true } });
  if (!group) notFound();
  const byMember = new Map(group.members.map((m) => [m.memberId, m]));
  const members = await db.member.findMany({
    where: { clubId: user.clubId, OR: [{ status: { not: "AUSGETRETEN" } }, { id: { in: [...byMember.keys()] } }] },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: { id: true, firstName: true, lastName: true, status: true },
  });
  const canWrite = can(user.role, "members:write");
  const canMail = can(user.role, "mail:send") && user.club.modules.includes("KOMMUNIKATION");

  return (
    <>
      <PageHeader
        title={group.name}
        description={
          <Link href="/mitglieder/gruppen" className="hover:underline">
            Alle Gruppen
          </Link>
        }
        actions={
          <>
            <LinkButton href={`/mitglieder?gruppe=${group.id}`} variant="secondary">
              <Users className="size-4" /> In der Mitgliederliste
            </LinkButton>
            {canMail && (
              <LinkButton href={`/nachrichten?gruppe=${group.id}`} variant="secondary">
                <Mail className="size-4" /> Rundschreiben
              </LinkButton>
            )}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Panel title={`Mitglieder (${group.members.length})`}>
          {canWrite ? (
            <form action={saveGroupMembers.bind(null, group.id)}>
              <ul className="divide-line mb-5 divide-y">
                {members.map((m) => {
                  const entry = byMember.get(m.id);
                  return (
                    <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                      <label className="flex items-center gap-3">
                        <input type="checkbox" name="member" value={m.id} defaultChecked={!!entry} className="size-4 accent-[var(--loden)]" />
                        <span>
                          {m.lastName} {m.firstName}
                          {m.status !== "AKTIV" && <span className="text-muted text-sm"> ({STATUS_LABELS[m.status]})</span>}
                        </span>
                      </label>
                      <label className="text-muted flex items-center gap-2 text-sm">
                        <input type="checkbox" name="leader" value={m.id} defaultChecked={!!entry?.leader} className="size-4 accent-[var(--loden)]" /> Leitung
                      </label>
                    </li>
                  );
                })}
              </ul>
              <Button type="submit">Mitglieder speichern</Button>
            </form>
          ) : (
            <ul className="space-y-1">
              {members
                .filter((m) => byMember.has(m.id))
                .map((m) => (
                  <li key={m.id}>
                    {m.firstName} {m.lastName}
                    {byMember.get(m.id)?.leader && <span className="text-muted text-sm"> (Leitung)</span>}
                  </li>
                ))}
            </ul>
          )}
        </Panel>
        {canWrite && (
          <div className="space-y-6">
            <Panel title="Gruppe bearbeiten">
              <GroupForm action={saveGroup.bind(null, group.id)} group={group} />
            </Panel>
            <Panel title="Löschen">
              <p className="text-muted mb-4 text-sm">Die Mitglieder bleiben erhalten, Termine der Gruppe gelten danach für alle.</p>
              <ActionButton action={deleteGroup} fields={{ id: group.id }} variant="danger" confirm={`Gruppe ${group.name} löschen?`}>
                Gruppe löschen
              </ActionButton>
            </Panel>
          </div>
        )}
      </div>
    </>
  );
}
