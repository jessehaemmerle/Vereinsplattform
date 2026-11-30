import { apiUser, forbidden } from "@/lib/api-auth";
import { debitRunXml } from "@/lib/direct-debit";
import { isoDateFile } from "@/lib/format";

export async function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await apiUser("finance:write", "FINANZEN");
  if (!user) return forbidden();
  const result = await debitRunXml(user.club, (await ctx.params).id);
  if (!result) return new Response("Nicht gefunden", { status: 404 });
  return new Response(result.xml, {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="lastschrift-${isoDateFile(result.run.collectionDate)}.xml"`,
      "Cache-Control": "private, no-store",
    },
  });
}
