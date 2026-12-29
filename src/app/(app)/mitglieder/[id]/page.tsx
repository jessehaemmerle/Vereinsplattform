import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail, Pencil, Send } from "lucide-react";
import { db } from "@/lib/db";
import { currentFeeYear, earliestFeeDate } from "@/lib/fee-year";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { ageOn, formatDate, formatDateTime, formatEur, toDateInput, viennaDay } from "@/lib/format";
import { LinkButton } from "@/components/ui/button";
import { Badge, Dl, PageHeader, Panel } from "@/components/ui/misc";
import { ActionButton } from "@/components/ui/confirm-form";
import { STATUS_LABELS, STATUS_TONES } from "../schema";
import { deleteMember, inviteMember, toggleFee } from "../actions";
import { FeePayForm } from "@/components/members/fee-pay";
import { resetUserMfa } from "../../einstellungen/actions";
import { hasFeature } from "@/lib/features";
import { X } from "lucide-react";
import { addHonor, deleteHonor } from "../ehrungen-actions";
import { HonorForm } from "./honor-form";

export default async function MemberPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await staff("members:read", "MITGLIEDER");
  const { id } = await params;
  const member = await db.member.findFirst({
    where: { id, clubId: user.clubId },
    include: {
      feeCategory: true,
      loans: { where: { returnedAt: null }, include: { item: true } },
      user: { include: { _count: { select: { passkeys: true } } } },
      transactions: { orderBy: { date: "desc" }, take: 50 },
      groups: { include: { group: true } },
      honors: { orderBy: { awardedOn: "desc" } },
    },
  });
  if (!member) notFound();
  const year = currentFeeYear(user.club);
  const paid = member.feePaidYear === year;
  // the day the fee of this year was booked for
  const paidOn = paid ? (member.transactions.find((t) => t.feeYear === year)?.date ?? null) : null;
  const canWrite = can(user.role, "members:write");
  const canMail = can(user.role, "mail:send") && user.club.modules.includes("KOMMUNIKATION");
  const address = [member.street, [member.zip, member.city].filter(Boolean).join(" ")].filter(Boolean).join(", ");

  return (
    <>
      <PageHeader
        title={`${member.firstName} ${member.lastName}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_TONES[member.status]}>{STATUS_LABELS[member.status]}</Badge>
            {member.function && <span>{member.function}</span>}
          </span>
        }
        actions={
          <>
            {canMail && (
              <LinkButton href={`/mitglieder/${member.id}/nachricht`} variant="secondary">
                <Mail className="size-4" /> Nachricht
              </LinkButton>
            )}
            {canWrite && (
              <LinkButton href={`/mitglieder/${member.id}/bearbeiten`}>
                <Pencil className="size-4" /> Bearbeiten
              </LinkButton>
            )}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-6">
          <Panel title="Kontakt und Person">
            <Dl
              items={[
                [
                  "E-Mail",
                  <a key="m" href={`mailto:${member.email}`} className="text-loden hover:underline">
                    {member.email}
                  </a>,
                ],
                ["Telefon", member.phone],
                ["Adresse", address || null],
                ["Geburtstag", member.birthday ? `${formatDate(member.birthday)} (${ageOn(member.birthday)} Jahre)` : null],
                ["Geburtstagsmail", member.birthdayMail ? "wird gesendet" : "nein"],
                ["Eingetreten", formatDate(member.joinedAt)],
                ...(hasFeature(user.club, "GRUPPEN")
                  ? ([
                      [
                        "Gruppen",
                        member.groups.length ? (
                          <span key="g" className="flex flex-wrap gap-2">
                            {member.groups.map((g) => (
                              <Link key={g.groupId} href={`/mitglieder/gruppen/${g.groupId}`}>
                                <Badge tone="loden">
                                  {g.group.name}
                                  {g.leader ? " (Leitung)" : ""}
                                </Badge>
                              </Link>
                            ))}
                          </span>
                        ) : null,
                      ],
                    ] as [string, React.ReactNode][])
                  : []),
                ...(member.leftAt ? ([["Ausgetreten", formatDate(member.leftAt)]] as [string, string][]) : []),
              ]}
            />
            {member.notes && <p className="bg-paper text-muted mt-5 rounded-md p-3 text-sm whitespace-pre-wrap">{member.notes}</p>}
          </Panel>
          <Panel title="Buchungen">
            {member.transactions.length === 0 ? (
              <p className="text-muted text-sm">Noch keine Buchungen mit diesem Mitglied verknüpft.</p>
            ) : (
              <ul className="divide-line divide-y text-sm">
                {member.transactions.map((t) => (
                  <li key={t.id} className="flex justify-between gap-4 py-2">
                    <span>
                      {formatDate(t.date)} · {t.description ?? t.category}
                    </span>
                    <span className={t.type === "EINNAHME" ? "text-ok" : "text-danger"}>
                      {t.type === "EINNAHME" ? "+" : "−"}
                      {formatEur(t.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <div className="space-y-6">
          <Panel title={`Beitrag ${year}`}>
            {Number(member.fee) === 0 ? (
              <p className="text-muted">Beitragsfrei</p>
            ) : (
              <>
                <p className="text-2xl font-semibold">{formatEur(member.fee)}</p>
                {member.feeCategory && <p className="text-muted text-sm">Kategorie {member.feeCategory.name}</p>}
                <p className="mt-1 mb-4">
                  <Badge tone={paid ? "ok" : "warn"}>{paid ? "bezahlt" : "offen"}</Badge>
                </p>
                {paidOn && (
                  <p className="text-muted -mt-2 mb-4 text-sm" data-testid="fee-paid-on">
                    Gebucht mit Datum {formatDate(paidOn)}
                  </p>
                )}
                {can(user.role, "fees:write") &&
                  (paid ? (
                    <ActionButton
                      action={toggleFee}
                      fields={{ id: member.id, want: "revert" }}
                      variant="ghost"
                      size="md"
                      confirm="Zahlung zurücknehmen? Die automatische Buchung wird gelöscht."
                    >
                      Zahlung zurücknehmen
                    </ActionButton>
                  ) : (
                    <FeePayForm action={toggleFee} memberId={member.id} today={toDateInput(viennaDay())} earliest={toDateInput(earliestFeeDate(year))} />
                  ))}
              </>
            )}
          </Panel>
          {hasFeature(user.club, "EHRUNGEN") && (
            <Panel title="Ehrungen">
              {member.honors.length === 0 ? (
                <p className="text-muted mb-4 text-sm">Noch keine Ehrungen eingetragen.</p>
              ) : (
                <ul className="divide-line mb-4 divide-y text-sm" data-testid="member-honors">
                  {member.honors.map((h) => (
                    <li key={h.id} className="flex items-start justify-between gap-3 py-2">
                      <span>
                        <span className="font-medium">{h.title}</span>
                        <span className="text-muted block">
                          {formatDate(h.awardedOn)}
                          {h.note ? ` · ${h.note}` : ""}
                        </span>
                      </span>
                      {canWrite && (
                        <ActionButton action={deleteHonor} fields={{ id: h.id }} variant="ghost" confirm={`Ehrung „${h.title}“ entfernen?`}>
                          <X className="size-3.5" aria-label={`${h.title} entfernen`} />
                        </ActionButton>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canWrite && <HonorForm action={addHonor.bind(null, member.id)} today={toDateInput(viennaDay())} />}
            </Panel>
          )}
          {member.loans.length > 0 && (
            <Panel title="Ausgeliehen">
              <ul className="divide-line divide-y text-sm" data-testid="member-loans">
                {member.loans.map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/inventar/${l.itemId}`} className="hover:underline">
                      {l.item.name}
                      {l.item.identifier && <span className="text-muted"> (Nr. {l.item.identifier})</span>}
                    </Link>
                    <span className="text-muted">seit {formatDate(l.lentAt)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title="Mitgliederbereich">
            {member.user?.passwordHash ? (
              <p className="text-sm">Zugang aktiv{member.user.lastLoginAt ? `, zuletzt angemeldet am ${formatDateTime(member.user.lastLoginAt)}` : ""}.</p>
            ) : (
              <p className="text-muted mb-4 text-sm">
                Noch kein Zugang. Mit einer Einladung legt das Mitglied selbst ein Passwort fest und sieht dann seine Daten, Termine und freigegebene Dokumente.
              </p>
            )}
            {member.user && (member.user.totpEnabledAt || member.user._count.passkeys > 0) && can(user.role, "club:manage") && member.user.id !== user.id && (
              <div className="mt-3">
                <ActionButton
                  action={resetUserMfa}
                  fields={{ id: member.user.id }}
                  variant="ghost"
                  confirm="Zwei-Faktor-Anmeldung zurücksetzen? Die Person wird abgemeldet und per E-Mail informiert."
                >
                  2FA zurücksetzen
                </ActionButton>
              </div>
            )}
            {canWrite && !member.user?.passwordHash && member.status !== "AUSGETRETEN" && (
              <ActionButton action={inviteMember} fields={{ id: member.id }} size="md">
                <Send className="size-4" /> Einladung senden
              </ActionButton>
            )}
          </Panel>
          {canWrite && (
            <Panel title="Löschen">
              <p className="text-muted mb-4 text-sm">
                Für ausgetretene Mitglieder reicht meist der Status „Ausgetreten“. Löschen entfernt alle Daten endgültig.
              </p>
              <ActionButton
                action={deleteMember}
                fields={{ id: member.id }}
                variant="danger"
                size="md"
                confirm={`${member.firstName} ${member.lastName} endgültig löschen?`}
              >
                Mitglied löschen
              </ActionButton>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
