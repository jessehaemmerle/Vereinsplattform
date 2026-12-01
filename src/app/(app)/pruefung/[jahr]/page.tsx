import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Download, MessageCircleQuestion } from "lucide-react";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { defaultResult, loadAudit } from "@/lib/audit";
import { formatDate, formatDateTime, formatEur, viennaYear } from "@/lib/format";
import { cn } from "@/lib/cn";
import { buttonClass } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/confirm-form";
import { Badge, Dl, Notice, PageHeader, Panel, Table, Td } from "@/components/ui/misc";
import { checkAll, reopenAudit, toggleChecked } from "../actions";
import { AnswerForm, QuestionForm, ReportForm } from "../forms";

export const metadata = { title: "Rechnungsprüfung" };

const FILTERS = [
  ["", "Alle"],
  ["offen", "Ungeprüft"],
  ["rueckfragen", "Rückfragen"],
] as const;

export default async function AuditPage({ params, searchParams }: { params: Promise<{ jahr: string }>; searchParams: Promise<{ filter?: string }> }) {
  const user = await staff("finance:read", "FINANZEN");
  const year = Number((await params).jahr);
  if (!Number.isInteger(year) || year < 1990 || year > viennaYear()) notFound();
  const { filter = "" } = await searchParams;
  const { audit, rows, figures, counts } = await loadAudit(user.club, year);
  const auditor = can(user.role, "audit:write");
  const treasurer = can(user.role, "finance:write");
  const closed = !!audit?.completedAt;
  const editable = auditor && !closed;
  const shown = rows.filter((r) => (filter === "offen" ? !r.check : filter === "rueckfragen" ? r.check?.state === "QUERY" || !!r.check?.question : true));
  const auditorNames =
    audit?.auditors ??
    (await db.user.findMany({ where: { clubId: user.clubId, role: "RECHNUNGSPRUEFER" }, select: { name: true } })).map((u) => u.name).join(", ");
  const pct = counts.total ? Math.round((counts.checked / counts.total) * 100) : 0;

  return (
    <>
      <PageHeader
        title={`Rechnungsprüfung ${year}`}
        description={
          <Link href="/pruefung" className="hover:underline">
            Alle Jahre
          </Link>
        }
        actions={
          closed ? (
            <a href={`/api/pruefung/${year}/bericht`} className={buttonClass("primary")}>
              <Download className="size-4" /> Prüfbericht (PDF)
            </a>
          ) : undefined
        }
      />
      {year === viennaYear() && !closed && (
        <div className="mb-6">
          <Notice tone="warn">Das Rechnungsjahr läuft noch. Geprüft wird üblicherweise nach dem Jahresabschluss.</Notice>
        </div>
      )}
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Panel title="Kassastand">
          <Dl
            items={[
              ["Anfangsbestand", formatEur(figures.opening)],
              ["Einnahmen", formatEur(figures.income)],
              ["Ausgaben", formatEur(figures.expense)],
              ["Endbestand", <strong key="c">{formatEur(figures.closing)}</strong>],
            ]}
          />
          <p className="text-muted mt-4 text-sm">Der Endbestand muss mit Kassa und Kontoauszug zum 31.12. übereinstimmen.</p>
        </Panel>
        <Panel title="Stand der Prüfung">
          <p className="text-2xl font-semibold" data-testid="audit-progress">
            {counts.checked} von {counts.total} geprüft
          </p>
          <div className="bg-line/60 mt-2 h-2 overflow-hidden rounded-full" aria-hidden>
            <div className="bg-loden h-full" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-muted mt-3 text-sm">
            {counts.queries ? `${counts.queries} Rückfragen, davon ${counts.unanswered} unbeantwortet.` : "Keine Rückfragen."}
            {closed && ` Abgeschlossen am ${formatDate(audit!.completedAt)}.`}
          </p>
          {editable && counts.total > counts.checked + counts.queries && (
            <div className="mt-4">
              <ActionButton
                action={checkAll}
                fields={{ year: String(year) }}
                confirm="Alle Buchungen ohne Rückfrage als geprüft markieren? Mach das erst, wenn ihr die Belege tatsächlich gesehen habt."
              >
                <Check className="size-4" /> Alle übrigen als geprüft markieren
              </ActionButton>
            </div>
          )}
        </Panel>
      </div>

      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Filter">
        {FILTERS.map(([value, label]) => (
          <Link
            key={value}
            href={`/pruefung/${year}${value ? `?filter=${value}` : ""}`}
            aria-current={filter === value ? "page" : undefined}
            className={cn("border-line rounded-full border px-3 py-1 text-sm", filter === value && "border-loden bg-loden-soft text-loden")}
          >
            {label}
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <p className="text-muted mb-8 text-sm">Keine Buchungen in dieser Ansicht.</p>
      ) : (
        <div className="mb-8">
          <Table
            head={[
              "Datum",
              "Buchung",
              <span key="a" className="block text-right">
                Betrag
              </span>,
              "Prüfung",
            ]}
          >
            {shown.map((r) => (
              <tr key={r.id} data-testid="audit-row">
                <Td className="text-muted align-top whitespace-nowrap">{formatDate(r.date)}</Td>
                <Td className="align-top">
                  <p>{r.description || r.category}</p>
                  <p className="text-muted text-xs">
                    {r.category}
                    {r.member ? ` · ${r.member.firstName} ${r.member.lastName}` : ""}
                  </p>
                  {r.check?.question && (
                    <div className="bg-paper mt-2 space-y-1 rounded-md p-3 text-sm">
                      <p>
                        <MessageCircleQuestion className="text-brass mr-1 inline size-4" />
                        <strong>Rückfrage</strong> ({r.check.checkedBy}): {r.check.question}
                      </p>
                      {r.check.answer ? (
                        <p>
                          <strong>Antwort</strong> ({formatDateTime(r.check.answeredAt)}): {r.check.answer}
                        </p>
                      ) : (
                        <p className="text-muted">Noch nicht beantwortet.</p>
                      )}
                      {treasurer && !closed && r.check.state === "QUERY" && (
                        <details className="pt-1">
                          <summary className="text-loden cursor-pointer text-sm">{r.check.answer ? "Antwort ändern" : "Beantworten"}</summary>
                          <div className="pt-2">
                            <AnswerForm checkId={r.check.id} answer={r.check.answer} />
                          </div>
                        </details>
                      )}
                    </div>
                  )}
                  {editable && (
                    <details className="pt-2">
                      <summary className="text-muted cursor-pointer text-xs">{r.check?.question ? "Rückfrage ändern" : "Rückfrage stellen"}</summary>
                      <div className="pt-2">
                        <QuestionForm year={year} transactionId={r.id} question={r.check?.question} />
                      </div>
                    </details>
                  )}
                </Td>
                <Td className={cn("text-right align-top font-medium whitespace-nowrap", r.type === "EINNAHME" ? "text-ok" : "text-danger")}>
                  {r.type === "EINNAHME" ? "+" : "−"} {formatEur(r.amount)}
                </Td>
                <Td className="align-top whitespace-nowrap">
                  <div className="flex flex-col items-start gap-2">
                    {r.check?.state === "OK" ? (
                      <Badge tone="ok">geprüft</Badge>
                    ) : r.check?.state === "QUERY" ? (
                      <Badge tone="warn">Rückfrage</Badge>
                    ) : (
                      <Badge>offen</Badge>
                    )}
                    {editable && (
                      <ActionButton
                        action={toggleChecked}
                        fields={{ year: String(year), transactionId: r.id }}
                        variant={r.check?.state === "OK" ? "ghost" : "secondary"}
                      >
                        {r.check?.state === "OK" ? (
                          "Zurücknehmen"
                        ) : (
                          <>
                            <Check className="size-4" /> Geprüft
                          </>
                        )}
                      </ActionButton>
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        </div>
      )}

      {closed ? (
        <Panel title="Prüfbericht">
          <Dl
            items={[
              ["Rechnungsprüfer", audit!.auditors],
              [
                "Ergebnis",
                <span key="r" className="whitespace-pre-wrap">
                  {audit!.result}
                </span>,
              ],
              ["Empfehlung", audit!.discharge ? "Entlastung des Vorstands empfohlen" : "Entlastung nicht empfohlen"],
            ]}
          />
          {auditor && (
            <div className="mt-5">
              <ActionButton
                action={reopenAudit}
                fields={{ year: String(year) }}
                variant="ghost"
                confirm="Prüfung wieder öffnen? Der Kassier kann dann wieder Buchungen dieses Jahres ändern."
              >
                Prüfung wieder öffnen
              </ActionButton>
            </div>
          )}
        </Panel>
      ) : auditor ? (
        <Panel title="Prüfung abschließen">
          <p className="text-muted mb-4 text-sm">
            Mit dem Abschluss entsteht der Prüfbericht für die Generalversammlung. Buchungen dieses Jahres können danach nicht mehr geändert werden.
          </p>
          <ReportForm year={year} auditors={auditorNames} result={audit?.result ?? defaultResult(year, user.club.name)} />
        </Panel>
      ) : (
        <p className="text-muted text-sm">Abschließen können nur Zugänge mit der Rolle Rechnungsprüfer (Einstellungen → Vorstand und Zugänge).</p>
      )}
    </>
  );
}
