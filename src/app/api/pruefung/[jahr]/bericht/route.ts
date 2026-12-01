import { apiUser, forbidden } from "@/lib/api-auth";
import { loadAudit } from "@/lib/audit";
import { formatDate, formatEur } from "@/lib/format";
import { renderDocument, type TextBlock } from "@/lib/pdf";
import { clubPdfBrand } from "@/lib/pdf-brand";

export async function GET(_: Request, ctx: { params: Promise<{ jahr: string }> }) {
  const user = await apiUser("finance:read", "FINANZEN");
  if (!user) return forbidden();
  const year = Number((await ctx.params).jahr);
  if (!Number.isInteger(year)) return new Response("Nicht gefunden", { status: 404 });
  const { audit, rows, figures, counts } = await loadAudit(user.club, year);
  if (!audit?.completedAt) return new Response("Die Prüfung ist noch nicht abgeschlossen.", { status: 404 });

  const queries = rows.filter((r) => r.check?.question);
  const blocks: TextBlock[] = [
    { heading: "Prüfungszeitraum", text: `1. Jänner bis 31. Dezember ${year}` },
    {
      heading: "Kassastand",
      text: [
        `Anfangsbestand 1.1.${year}: ${formatEur(figures.opening)}`,
        `Einnahmen: ${formatEur(figures.income)}`,
        `Ausgaben: ${formatEur(figures.expense)}`,
        `Endbestand 31.12.${year}: ${formatEur(figures.closing)}`,
      ].join("\n"),
    },
    {
      heading: "Umfang der Prüfung",
      text: `${counts.checked} von ${counts.total} Buchungen wurden einzeln geprüft${counts.total ? ` (${Math.round((counts.checked / counts.total) * 100)} %)` : ""}.${queries.length ? ` Zu ${queries.length} Buchungen gab es Rückfragen an den Kassier.` : ""}`,
    },
  ];
  if (queries.length) {
    blocks.push({
      heading: "Rückfragen und Antworten",
      text: queries
        .map(
          (r) =>
            `${formatDate(r.date)}, ${r.description || r.category}, ${r.type === "EINNAHME" ? "+" : "-"}${formatEur(r.amount)}\nFrage: ${r.check!.question}\nAntwort: ${r.check!.answer ?? "keine"}`,
        )
        .join("\n\n"),
    });
  }
  blocks.push({ heading: "Ergebnis", text: audit.result ?? "" });
  blocks.push({
    heading: "Empfehlung",
    text: audit.discharge
      ? "Die Rechnungsprüfer empfehlen der Generalversammlung, dem Vorstand die Entlastung zu erteilen."
      : "Die Rechnungsprüfer empfehlen der Generalversammlung nicht, dem Vorstand die Entlastung zu erteilen.",
  });
  const names = (audit.auditors ?? "").split(/\s*(?:,|\bund\b)\s*/).filter(Boolean);
  blocks.push({ text: `${formatDate(audit.completedAt)}\n\n\n${names.map((n) => `_______________________\n${n}`).join("\n\n")}` });

  const pdf = await renderDocument({
    title: `Prüfbericht ${year}`,
    subtitle: `Rechnungsprüfung ${user.club.name}`,
    blocks,
    brand: await clubPdfBrand(user.club),
  });
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="pruefbericht-${year}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
