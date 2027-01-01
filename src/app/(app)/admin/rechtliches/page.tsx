import { requirePlatformAdmin } from "@/lib/auth";
import { getPlatformSettings, missingFields } from "@/lib/legal";
import { rootUrl } from "@/lib/hosts";
import { Notice, PageHeader } from "@/components/ui/misc";
import { LegalForm } from "./legal-form";
import { MailTest } from "./mail-test";
import { deliveryReports, mailConfigured } from "@/lib/mail";
import { FAILURE_EVENTS } from "@/lib/delivery-events";
import { Panel } from "@/components/ui/misc";

export const metadata = { title: "Rechtliches" };

export default async function LegalAdminPage() {
  await requirePlatformAdmin();
  const settings = await getPlatformSettings();
  const missing = missingFields(settings);
  const reports = deliveryReports();
  const webhookUrl = rootUrl("/api/webhooks/lettermint");
  return (
    <>
      <PageHeader
        title="Rechtliches"
        description={
          <>
            Diese Angaben erscheinen im{" "}
            <a href={rootUrl("/impressum")} className="text-loden hover:underline" target="_blank" rel="noreferrer">
              Impressum
            </a>
            , in der{" "}
            <a href={rootUrl("/datenschutz")} className="text-loden hover:underline" target="_blank" rel="noreferrer">
              Datenschutzerklärung
            </a>{" "}
            und im Muster-Auftragsverarbeitungsvertrag.
          </>
        }
      />
      <div className="mb-6 space-y-3">
        {missing.length > 0 && (
          <Notice tone="warn">
            Pflichtangaben fehlen noch ({missing.length}). Bis dahin zeigen die öffentlichen Seiten Platzhalter – vor dem Livegang ausfüllen.
          </Notice>
        )}
        <Notice>
          Die Texte sind Vorlagen nach österreichischem Recht und ersetzen keine Rechtsberatung. Lass sie vor dem Livegang von einer Fachperson prüfen.
        </Notice>
      </div>
      <Panel title="E-Mail-Versand" className="mb-8 max-w-3xl">
        <p className="text-muted mb-4 text-sm">
          {mailConfigured()
            ? "Einladungen, Passwort-Links und Rundschreiben laufen über den Mailserver aus SMTP_* in der .env. Hier prüfst du, ob er erreichbar ist."
            : "SMTP_HOST ist nicht gesetzt – E-Mails werden nicht verschickt, sondern nur ins Server-Log geschrieben."}
        </p>
        <MailTest />
        <div className="border-line mt-6 border-t pt-5" data-testid="delivery-reports">
          <h3 className="mb-2 font-semibold">Zustellberichte</h3>
          {reports === "webhook" && (
            <p className="text-muted text-sm">
              Eingerichtet: Meldet Lettermint, dass eine E-Mail eines Rundschreibens oder einer Einladung nicht angekommen ist, steht das im Versandprotokoll
              des Vereins, und wer gesendet hat, bekommt eine E-Mail mit allen betroffenen Adressen. Lettermint liefert an{" "}
              <code className="break-all">{webhookUrl}</code>.
            </p>
          )}
          {reports === "missing" && (
            <>
              <Notice tone="warn">
                Noch nicht eingerichtet: Kommt eine E-Mail zurück (Adresse gibt es nicht, Postfach voll), erfährt das derzeit niemand.
              </Notice>
              <ol className="text-muted mt-3 list-decimal space-y-1 pl-5 text-sm">
                <li>
                  In Lettermint unter <strong>Webhooks → Create webhook</strong> diese Adresse eintragen: <code className="break-all">{webhookUrl}</code>
                </li>
                <li>
                  Unter <strong>Settings → Events</strong> einschalten:{" "}
                  {FAILURE_EVENTS.map((event, index) => (
                    <span key={event}>
                      {index > 0 && ", "}
                      <code>{event}</code>
                    </span>
                  ))}
                </li>
                <li>
                  Das <strong>Signing secret</strong> (beginnt mit <code>whsec_</code>) als <code>LETTERMINT_WEBHOOK_SECRET</code> in die <code>.env</code> am
                  Server schreiben und die App neu starten.
                </li>
                <li>
                  In Lettermint <strong>Send test event</strong> drücken: Die Zustellung muss dort als erfolgreich erscheinen.
                </li>
              </ol>
            </>
          )}
          {reports === "none" && (
            <p className="text-muted text-sm">
              Zustellberichte gibt es beim Versand über Lettermint (<code>LETTERMINT_API_TOKEN</code>). Über SMTP gehen Rückläufer als E-Mail an die
              Absenderadresse; die Plattform sieht sie nicht.
            </p>
          )}
        </div>
      </Panel>
      <LegalForm s={settings} />
    </>
  );
}
