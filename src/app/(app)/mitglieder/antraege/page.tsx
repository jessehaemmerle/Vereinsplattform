import { Check } from "lucide-react";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { clubUrl } from "@/lib/hosts";
import { formatDate, formatDateTime, formatEur } from "@/lib/format";
import { formatIban } from "@/lib/sepa";
import { Button } from "@/components/ui/button";
import { CopyField } from "@/components/copy-field";
import { Dl, EmptyState, PageHeader, Panel } from "@/components/ui/misc";
import { acceptApplication, rejectApplication } from "./actions";

export const metadata = { title: "Beitrittsanträge" };

export default async function ApplicationsPage() {
  const user = await staff("members:read", "MITGLIEDER", "BEITRITT");
  const apps = await db.membershipApplication.findMany({ where: { clubId: user.clubId }, orderBy: { createdAt: "asc" }, include: { feeCategory: true } });
  const canWrite = can(user.role, "members:write");
  return (
    <>
      <PageHeader title="Beitrittsanträge" description="Anträge aus dem Online-Formular. Angenommene werden Mitglieder, abgelehnte werden gelöscht." />
      {apps.length === 0 ? (
        <>
          <EmptyState title="Keine offenen Anträge">Teile den Link zum Formular auf eurer Website oder in sozialen Netzwerken.</EmptyState>
          <div className="mt-6 max-w-xl">
            <CopyField value={clubUrl(user.club.slug, "/beitreten")} />
          </div>
        </>
      ) : (
        <div className="space-y-6">
          {apps.map((a) => {
            const address = [a.street, [a.zip, a.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");
            return (
              <Panel key={a.id} title={`${a.firstName} ${a.lastName}`} actions={<span className="text-muted text-sm">{formatDateTime(a.createdAt)}</span>}>
                <Dl
                  items={[
                    ["E-Mail", a.email],
                    ["Telefon", a.phone],
                    ["Geburtsdatum", a.birthday ? formatDate(a.birthday) : null],
                    ["Adresse", address || null],
                    ["Mitgliedschaft", a.feeCategory ? `${a.feeCategory.name} (${formatEur(a.feeCategory.amount)})` : null],
                    ["Lastschrift", a.sepaIban ? `Mandat erteilt, ${formatIban(a.sepaIban)}${a.sepaHolder ? `, Inhaber ${a.sepaHolder}` : ""}` : "nein"],
                    ["Nachricht", a.message ? <span className="whitespace-pre-wrap">{a.message}</span> : null],
                  ]}
                />
                {canWrite && (
                  <div className="border-line mt-5 grid gap-6 border-t pt-5 md:grid-cols-2">
                    <form action={acceptApplication} className="space-y-3">
                      <input type="hidden" name="id" value={a.id} />
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="welcome" defaultChecked className="size-4 accent-[var(--loden)]" /> Willkommens-E-Mail senden
                      </label>
                      <Button type="submit">
                        <Check className="size-4" /> Als Mitglied aufnehmen
                      </Button>
                    </form>
                    <form action={rejectApplication} className="space-y-3">
                      <input type="hidden" name="id" value={a.id} />
                      <label className="block text-sm">
                        <span className="text-muted">Begründung (optional)</span>
                        <textarea name="reason" rows={2} className="border-line bg-surface mt-1 block w-full rounded-md border px-3 py-2" />
                      </label>
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" name="notify" className="size-4 accent-[var(--loden)]" /> Person per E-Mail informieren
                      </label>
                      <Button type="submit" variant="ghost">
                        Ablehnen und löschen
                      </Button>
                    </form>
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
      )}
    </>
  );
}
