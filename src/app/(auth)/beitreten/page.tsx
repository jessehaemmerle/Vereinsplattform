import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireTenantClub } from "@/lib/tenant";
import { hasFeature } from "@/lib/features";
import { formToken } from "@/lib/form-token";
import { formatEur } from "@/lib/format";
import { rootUrl } from "@/lib/hosts";
import { JoinForm } from "./join-form";

export const metadata = { title: "Mitglied werden" };

export default async function JoinPage() {
  const club = await requireTenantClub();
  if (!club || !hasFeature(club, "BEITRITT")) notFound();
  const categories = await db.feeCategory.findMany({ where: { clubId: club.id }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return (
    <>
      <h1 className="text-[28px] font-semibold tracking-[-0.01em]">Mitglied werden</h1>
      <p className="text-muted mt-1 mb-8 whitespace-pre-line">
        {club.joinIntro || `Schön, dass du beim ${club.name} mitmachen willst. Fülle den Antrag aus, der Vorstand meldet sich bei dir.`}
      </p>
      <JoinForm
        token={formToken()}
        club={{ name: club.name, creditorId: club.creditorId, sepa: !!club.creditorId && !!club.iban }}
        categories={categories.map((c) => ({ id: c.id, label: `${c.name} (${formatEur(c.amount)} im Jahr)` }))}
      />
      <p className="text-muted mt-6 text-xs">
        Wie wir mit deinen Daten umgehen, steht in der{" "}
        <a href={rootUrl("/datenschutz")} className="underline-offset-4 hover:underline">
          Datenschutzerklärung
        </a>
        .
      </p>
      <p className="mt-8 text-sm">
        <Link href="/login" className="text-loden underline-offset-4 hover:underline">
          Schon Mitglied? Zur Anmeldung
        </Link>
      </p>
    </>
  );
}
