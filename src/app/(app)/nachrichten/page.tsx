import { ensureBirthdayTemplate } from "@/lib/birthday-template";
import Link from "next/link";
import { Plus } from "lucide-react";
import { db } from "@/lib/db";
import { currentFeeYear } from "@/lib/fee-year";
import { staff } from "@/lib/guard";
import { formatDateTime } from "@/lib/format";
import { mailConfigured } from "@/lib/mail";
import { LinkButton } from "@/components/ui/button";
import { Notice, PageHeader, Panel } from "@/components/ui/misc";
import { Checkbox } from "@/components/ui/form";
import { MessageForm } from "@/components/message-form";
import { RecipientGroups } from "@/components/recipient-groups";
import { sendCircular } from "./actions";
import { groupOptions } from "@/lib/groups";
import { AutoRefresh } from "@/components/auto-refresh";

export const metadata = { title: "Nachrichten" };

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ gruppe?: string }> }) {
  const user = await staff("mail:send", "KOMMUNIKATION");
  const { gruppe } = await searchParams;
  const groups = await groupOptions(user.club);
  // the birthday greeting is a template every club has from the start
  await ensureBirthdayTemplate(user.clubId);
  const [templates, log, counts] = await Promise.all([
    db.emailTemplate.findMany({ where: { clubId: user.clubId }, orderBy: { name: "asc" } }),
    db.emailLog.findMany({ where: { clubId: user.clubId }, orderBy: { sentAt: "desc" }, take: 15 }),
    db.member.groupBy({ by: ["status"], where: { clubId: user.clubId }, _count: true }),
  ]);
  return (
    <>
      <PageHeader title="Nachrichten" description="Rundschreiben an Mitglieder. Jede Person bekommt eine eigene E-Mail – Adressen bleiben unter euch." />
      {!mailConfigured() && (
        <div className="mb-6">
          <Notice tone="warn">Es ist kein SMTP-Server eingerichtet. E-Mails werden nur ins Server-Log geschrieben.</Notice>
        </div>
      )}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Panel title="Rundschreiben">
          <MessageForm action={sendCircular} templates={templates} cancelHref="/dashboard">
            <RecipientGroups counts={Object.fromEntries(counts.map((c) => [c.status, c._count]))} groups={groups} selectedGroup={gruppe} />
            <Checkbox
              name="onlyUnpaid"
              label={`Nur mit offenem Beitrag ${currentFeeYear(user.club)}`}
              hint="Für Zahlungserinnerungen. Zusätzliche Platzhalter: {{beitrag}}, {{iban}}"
            />
          </MessageForm>
        </Panel>
        <div className="space-y-6">
          <Panel
            title="Vorlagen"
            actions={
              <LinkButton href="/nachrichten/vorlagen/neu" variant="ghost" size="sm">
                <Plus className="size-4" /> Neu
              </LinkButton>
            }
          >
            {templates.length === 0 ? (
              <p className="text-muted text-sm">Speichere wiederkehrende Texte wie Zahlungserinnerung oder Einladung zur Generalversammlung.</p>
            ) : (
              <ul className="space-y-2">
                {templates.map((t) => (
                  <li key={t.id}>
                    <Link href={`/nachrichten/vorlagen/${t.id}`} className="hover:text-loden hover:underline">
                      {t.name}
                    </Link>
                    {t.purpose === "BIRTHDAY" && (
                      <span className="text-muted block text-sm">
                        {user.club.birthdayMails ? "geht automatisch am Geburtstag hinaus" : "für die Geburtstagsgrüße (derzeit ausgeschaltet)"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Zuletzt gesendet">
            {log.some((l) => l.body !== null && !l.finishedAt) && <AutoRefresh seconds={5} />}
            {log.length === 0 ? (
              <p className="text-muted text-sm">Noch nichts gesendet.</p>
            ) : (
              <ul className="space-y-3 text-sm">
                {log.map((l) => (
                  <li key={l.id}>
                    <Link href={`/nachrichten/versand/${l.id}`} className="hover:text-loden font-medium hover:underline">
                      {l.subject}
                    </Link>
                    <p className="text-muted">
                      {formatDateTime(l.sentAt)} · {l.recipients} gesendet
                      {l.failed ? <span className="text-danger">, {l.failed} fehlgeschlagen</span> : ""}
                      {l.body !== null && !l.finishedAt ? ", läuft noch" : ""}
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
