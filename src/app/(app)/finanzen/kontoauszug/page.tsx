import Link from "next/link";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/format";
import { Badge, PageHeader, Panel } from "@/components/ui/misc";
import { UploadForm } from "./upload-form";
import { uploadStatement } from "./actions";

export const metadata = { title: "Kontoauszug" };

export default async function StatementsPage() {
  const user = await staff("finance:read", "FINANZEN");
  const imports = await db.bankImport.findMany({
    where: { clubId: user.clubId },
    orderBy: { createdAt: "desc" },
    take: 30,
    include: { entries: { select: { state: true } } },
  });
  return (
    <>
      <PageHeader
        title="Kontoauszug importieren"
        description="Lade den Kontoauszug aus dem Online-Banking hoch. Die Plattform erkennt Zahlungen zu Rechnungen und Beiträgen und schlägt die Zuordnung vor – du bestätigst."
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <Panel title="Datei hochladen">
          {can(user.role, "finance:write") ? (
            <UploadForm action={uploadStatement} />
          ) : (
            <p className="text-muted text-sm">Importieren dürfen Vereins-Admin und Kassier.</p>
          )}
          <div className="text-muted mt-5 space-y-2 text-sm">
            <p>So kommst du zur Datei:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>George (Erste, Sparkasse): Konto → Umsätze → Exportieren → CSV oder camt.053</li>
              <li>Raiffeisen ELBA / Mein ELBA: Umsätze → Export → CSV</li>
              <li>Andere Banken: Umsatzexport als CSV oder „camt.053“</li>
            </ul>
            <p>Bereits importierte Zeilen werden erkannt und übersprungen, du kannst also überlappende Zeiträume hochladen.</p>
          </div>
        </Panel>
        <Panel title="Bisherige Importe">
          {imports.length === 0 ? (
            <p className="text-muted text-sm">Noch keine.</p>
          ) : (
            <ul className="divide-line divide-y text-sm">
              {imports.map((i) => {
                const open = i.entries.filter((e) => e.state === "OPEN").length;
                return (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-2">
                    <span>
                      <Link href={`/finanzen/kontoauszug/${i.id}`} className="font-medium hover:underline">
                        {i.fileName}
                      </Link>
                      <span className="text-muted block">
                        {formatDateTime(i.createdAt)}, {i.entries.length} neue Zeilen
                      </span>
                    </span>
                    {open ? <Badge tone="warn">{open} offen</Badge> : <Badge tone="ok">erledigt</Badge>}
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
