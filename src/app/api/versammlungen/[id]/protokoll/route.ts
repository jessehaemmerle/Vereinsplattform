import { db } from "@/lib/db";
import { apiUser, forbidden } from "@/lib/api-auth";
import { formatDateTime, slugify } from "@/lib/format";
import { renderDocument, type TextBlock } from "@/lib/pdf";
import { clubPdfBrand } from "@/lib/pdf-brand";
import { agendaItems, RESULT_LABELS } from "@/lib/meetings";

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await apiUser("notes:read", "NOTIZEN");
  if (!user) return forbidden();
  const { id } = await ctx.params;
  const meeting = await db.meeting.findFirst({ where: { id, clubId: user.clubId }, include: { resolutions: { orderBy: { position: "asc" } } } });
  if (!meeting) return new Response("Nicht gefunden", { status: 404 });

  const blocks: TextBlock[] = [
    {
      heading: "Tagesordnung",
      text: agendaItems(meeting.agenda)
        .map((t, i) => `${i + 1}. ${t}`)
        .join("\n"),
    },
  ];
  if (meeting.minutes) blocks.push({ heading: "Protokoll", text: meeting.minutes });
  if (meeting.resolutions.length) {
    blocks.push({
      heading: "Beschlüsse",
      text: meeting.resolutions
        .map((r) => {
          const votes =
            r.votesYes !== null || r.votesNo !== null || r.votesAbstain !== null
              ? ` (${r.votesYes ?? 0} dafür, ${r.votesNo ?? 0} dagegen, ${r.votesAbstain ?? 0} Enthaltungen)`
              : "";
          return `${r.position}. ${r.text}\nErgebnis: ${RESULT_LABELS[r.result]}${votes}`;
        })
        .join("\n\n"),
    });
  }
  blocks.push({ text: "\n\n_______________________          _______________________\nVorsitz                                              Protokoll" });

  const pdf = await renderDocument({
    title: meeting.title,
    subtitle: `${user.club.name}, ${formatDateTime(meeting.startsAt)}${meeting.location ? `, ${meeting.location}` : ""}`,
    blocks,
    brand: await clubPdfBrand(user.club),
  });
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="protokoll-${slugify(meeting.title)}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
