import Link from "next/link";
import { loadAllArticles } from "@/lib/wiki";
import { WIKI_SECTIONS } from "@/lib/wiki-nav";
import { WikiSearch } from "@/components/wiki/wiki-chrome";

export const metadata = {
  description: "Anleitungen für Vorstand, Kassier, Schriftführer und Mitglieder: Mitglieder, Beiträge, Kassabuch, Rechnungen, Termine und Einstellungen.",
};

const POPULAR: [string, string][] = [
  ["mitglieder-importieren", "Mitgliederliste aus Excel übernehmen"],
  ["beitragsrechnungen", "Mitgliedsbeiträge vorschreiben"],
  ["berichte-und-jahresabschluss", "Jahresabschluss für die Kassaprüfung"],
  ["zwei-faktor-anmeldung", "Zwei-Faktor-Anmeldung einrichten"],
  ["termine-und-kalender", "Termine ins Handy holen"],
];

export default async function WikiHome() {
  const articles = await loadAllArticles();
  const bySlug = Object.fromEntries(articles.map((a) => [a.slug, a]));
  return (
    <>
      <section className="border-line bg-surface border-b">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-8 sm:py-20">
          <h1 className="max-w-3xl text-[36px] leading-[1.1] font-semibold tracking-[-0.025em] sm:text-[48px]">
            Anleitungen für alles, was im Verein anfällt.
          </h1>
          <p className="text-muted mt-4 max-w-2xl text-lg leading-relaxed">
            Für Obleute, Kassiere, Schriftführer und Mitglieder – Schritt für Schritt, mit Bildern aus der Anwendung.
          </p>
          <div className="mt-8 max-w-2xl">
            <WikiSearch large />
          </div>
          <div className="mt-6 flex flex-wrap gap-2 text-sm">
            <span className="text-muted py-1.5 pr-1">Oft gesucht:</span>
            {POPULAR.map(([slug, label]) => (
              <Link key={slug} href={`/${slug}`} className="border-line hover:border-loden hover:text-loden rounded-full border bg-white/60 px-3 py-1.5">
                {label}
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-8">
        <Link
          href="/erste-schritte"
          className="bg-rail text-rail-ink group grid gap-2 rounded-lg p-6 sm:grid-cols-[1fr_auto] sm:items-center sm:p-8"
        >
          <span>
            <span className="block text-xl font-semibold">Neu im Vorstand oder gerade gestartet?</span>
            <span className="text-rail-ink/75 mt-1 block">In sieben Schritten vom ersten Login bis zur vollständigen Mitgliederliste.</span>
          </span>
          <span className="font-medium underline-offset-4 group-hover:underline">Erste Schritte lesen</span>
        </Link>

        <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
          {WIKI_SECTIONS.map((s) => (
            <section key={s.title} aria-labelledby={`sec-${s.slugs[0]}`}>
              <h2 id={`sec-${s.slugs[0]}`} className="border-loden border-b-2 pb-2 text-lg font-semibold">
                {s.title}
              </h2>
              <ul className="mt-3 space-y-3">
                {s.slugs.map((slug) => (
                  <li key={slug}>
                    <Link href={`/${slug}`} className="group block">
                      <span className="text-ink group-hover:text-loden font-medium group-hover:underline">{bySlug[slug].title}</span>
                      <span className="text-muted block text-[15px] leading-snug">{bySlug[slug].description}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
