import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/format";
import { deliveryReports } from "@/lib/mail";
import { BOUNCED_LABEL, DELIVERY_LABELS, MAILING_KIND_LABELS } from "@/lib/mailing-text";
import { LinkButton } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/confirm-form";
import { Badge, Dl, Notice, PageHeader, Panel, Table, Td } from "@/components/ui/misc";
import { AutoRefresh } from "@/components/auto-refresh";
import { resendFailed } from "../../actions";

export const metadata = { title: "Versandprotokoll" };

const TONES = { PENDING: "neutral", SENDING: "neutral", SENT: "ok", FAILED: "danger" } as const;
// failed first: they are what the board comes here for
const ORDER = { FAILED: 0, SENDING: 1, PENDING: 2, SENT: 3 } as const;

/** Who got a mailing and who did not. Meeting invitations lead here too, so the page does not depend on the module "Kommunikation". */
export default async function MailingPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await staff("mail:send");
  const { id } = await params;
  const log = await db.emailLog.findFirst({ where: { id, clubId: user.clubId }, include: { deliveries: { orderBy: { name: "asc" } } } });
  if (!log) notFound();
  const deliveries = [...log.deliveries].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const failed = deliveries.filter((d) => d.status === "FAILED").length;
  // came back after the mail provider had taken them
  const bounced = deliveries.filter((d) => d.status === "FAILED" && d.bouncedAt).length;
  const reports = deliveryReports();
  const open = deliveries.filter((d) => d.status === "PENDING" || d.status === "SENDING").length;
  const running = log.body !== null && !log.finishedAt;
  const back = user.club.modules.includes("KOMMUNIKATION") ? "/nachrichten" : log.meetingId ? `/versammlungen/${log.meetingId}` : "/dashboard";
  return (
    <>
      <PageHeader
        title={log.subject}
        description={`${MAILING_KIND_LABELS[log.kind]} vom ${formatDateTime(log.sentAt)}`}
        actions={
          <LinkButton href={back} variant="ghost">
            Zurück
          </LinkButton>
        }
      />
      {running && <AutoRefresh />}
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Panel title="Empfänger">
          {log.body === null ? (
            <p className="text-muted text-sm">
              Für diesen älteren Versand gibt es keine Liste der Empfänger: {log.recipients} gesendet{log.failed ? `, ${log.failed} fehlgeschlagen` : ""}.
            </p>
          ) : (
            <>
              {running && (
                <div className="mb-4">
                  <Notice>Der Versand läuft noch: {open} E-Mails warten. Die Seite aktualisiert sich von selbst, du kannst sie auch verlassen.</Notice>
                </div>
              )}
              {failed > 0 && !running && (
                <div className="mb-4 space-y-3">
                  <Notice tone="warn">
                    {failed === 1 ? "Eine E-Mail ist" : `${failed} E-Mails sind`} {bounced === failed ? "nicht angekommen" : "nicht hinausgegangen"}
                    {bounced > 0 && bounced < failed ? ` (${bounced} davon ${bounced === 1 ? "kam" : "kamen"} zurück)` : ""}. Stimmt eine Adresse nicht,
                    korrigiere sie zuerst beim Mitglied: der neue Versuch nimmt die aktuelle Adresse.
                  </Notice>
                  {can(user.role, "mail:send") && (
                    <ActionButton
                      action={resendFailed}
                      fields={{ id: log.id }}
                      confirm={`An ${failed === 1 ? "die eine Person" : `die ${failed} Personen`} erneut senden? Alle anderen bekommen nichts noch einmal.`}
                    >
                      {failed === 1 ? "Erneut senden" : `An ${failed} erneut senden`}
                    </ActionButton>
                  )}
                </div>
              )}
              <Table head={["Name", "E-Mail", "Stand"]}>
                {deliveries.map((d) => (
                  <tr key={d.id}>
                    <Td>{d.name}</Td>
                    <Td className="break-all">{d.email}</Td>
                    <Td>
                      <Badge tone={TONES[d.status]}>{d.status === "FAILED" && d.bouncedAt ? BOUNCED_LABEL : DELIVERY_LABELS[d.status]}</Badge>
                      {d.status === "FAILED" && d.error && <p className="text-muted mt-1 text-xs break-words">{d.error}</p>}
                      {d.status === "SENT" && d.attempts > 1 && <p className="text-muted mt-1 text-xs">im {d.attempts}. Versuch</p>}
                    </Td>
                  </tr>
                ))}
              </Table>
              {deliveries.length === 0 && <p className="text-muted mt-3 text-sm">Die Empfänger dieses Versands sind inzwischen gelöscht.</p>}
            </>
          )}
        </Panel>
        <div className="space-y-6">
          <Panel title="Überblick">
            <Dl
              items={[
                ["Empfänger", String(log.body === null ? log.recipients + log.failed : log.total)],
                ["Gesendet", String(log.recipients)],
                ["Fehlgeschlagen", String(log.failed)],
                ...(running ? ([["Wartet noch", String(open)]] as [string, string][]) : []),
              ]}
            />
            <p className="text-muted mt-3 text-xs">
              {reports === "webhook"
                ? "„Gesendet“ heißt: an den Mail-Dienst übergeben. Meldet er danach, dass eine Adresse nicht erreichbar ist, steht das hier, und wer gesendet hat, bekommt eine E-Mail mit allen Betroffenen. Ob eine Nachricht im Spam landete, sieht die Plattform nicht."
                : "„Gesendet“ heißt: an den Mail-Server übergeben. Ob die Nachricht im Postfach ankam oder im Spam landete, sieht die Plattform nicht."}
            </p>
          </Panel>
          {log.body !== null && (
            <Panel title="Text">
              <p className="text-sm whitespace-pre-wrap">{log.body}</p>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
