import type { Club, Role } from "@prisma/client";
import { FileText, RotateCcw, Undo2 } from "lucide-react";
import { db } from "@/lib/db";
import { can } from "@/lib/permissions";
import { formatEur, viennaYear } from "@/lib/format";
import { canStartNextFeeYear, currentFeeYear, startedEarly } from "@/lib/fee-year";
import { LinkButton } from "@/components/ui/button";
import { ActionButton } from "@/components/ui/confirm-form";
import { revertFeeYear, startFeeYear } from "@/app/(app)/mitglieder/actions";

/**
 * Fee year at a glance on the members and finance pages: how many fees are paid, a way to the
 * fee invoices (Soll-Rechnungen) and the button that starts the next fee year (sets every fee to open).
 */
export async function FeeYearPanel({ user, back }: { user: { clubId: string; role: Role; club: Club }; back: string }) {
  const { club } = user;
  if (!club.modules.includes("MITGLIEDER")) return null;
  const year = currentFeeYear(club);
  const base = { clubId: user.clubId, status: { not: "AUSGETRETEN" as const }, fee: { gt: 0 } };
  const [all, paid, open] = await Promise.all([
    db.member.count({ where: base }),
    db.member.count({ where: { ...base, feePaidYear: year } }),
    db.member.aggregate({ where: { ...base, OR: [{ feePaidYear: null }, { feePaidYear: { not: year } }] }, _sum: { fee: true } }),
  ]);
  const canFees = can(user.role, "fees:write");
  const showInvoices = club.modules.includes("FINANZEN") && can(user.role, "finance:read");
  const early = startedEarly(club);

  return (
    <section
      aria-label={`Beitragsjahr ${year}`}
      className="border-line bg-surface mb-5 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border px-5 py-4"
    >
      <div className="min-w-48 flex-1">
        <h2 className="font-semibold">Mitgliedsbeiträge {year}</h2>
        <p className="text-muted text-sm" data-testid="fee-year-summary">
          {all === 0
            ? "Noch kein Mitglied hat einen Beitrag hinterlegt."
            : `${paid} von ${all} bezahlt${paid < all ? `, offen ${formatEur(open._sum.fee ?? 0)}` : ""}.`}
          {early && ` Vorzeitig begonnen – das Kalenderjahr ist noch ${viennaYear()}.`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {showInvoices && (
          <LinkButton href={`/rechnungen/beitraege?jahr=${year}`} variant="secondary" size="sm">
            <FileText className="size-4" /> Beitragsrechnungen
          </LinkButton>
        )}
        {canFees && early && (
          <ActionButton
            action={revertFeeYear}
            fields={{ back }}
            variant="ghost"
            confirm={`Zurück auf das Beitragsjahr ${year - 1}? Die Bezahlt-Markierungen von ${year - 1} gelten dann wieder.`}
          >
            <Undo2 className="size-4" /> Zurück zu {year - 1}
          </ActionButton>
        )}
        {canFees && canStartNextFeeYear(club) && (
          <ActionButton
            action={startFeeYear}
            fields={{ back, year: String(year + 1) }}
            variant="secondary"
            confirm={`Beitragsjahr ${year + 1} beginnen?\n\nAlle Mitgliedsbeiträge stehen danach für ${year + 1} auf „offen“. Zahlungen und Rechnungen von ${year} bleiben im Kassabuch und unter Rechnungen erhalten.\n\nAm 1. Jänner passiert das ohnehin automatisch.`}
          >
            <RotateCcw className="size-4" /> Bezahlstatus zurücksetzen ({year + 1} beginnen)
          </ActionButton>
        )}
      </div>
    </section>
  );
}
