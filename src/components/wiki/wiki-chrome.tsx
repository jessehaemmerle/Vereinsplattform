import Link from "next/link";
import { Search } from "lucide-react";
import { platformName } from "@/lib/platform";
import { rootUrl } from "@/lib/hosts";
import { WIKI_SECTIONS } from "@/lib/wiki-nav";
import { Mark } from "@/components/public/site-chrome";

export function WikiSearch({ defaultValue, large }: { defaultValue?: string; large?: boolean }) {
  return (
    <form action="/suche" role="search" className="relative">
      <label htmlFor={large ? "wiki-q-large" : "wiki-q"} className="sr-only">
        In der Hilfe suchen
      </label>
      <Search className={`text-muted pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 ${large ? "size-5" : "size-4"}`} aria-hidden />
      <input
        id={large ? "wiki-q-large" : "wiki-q"}
        name="q"
        type="search"
        defaultValue={defaultValue}
        placeholder={large ? "Zum Beispiel: Mitglieder importieren, Rechnung stornieren …" : "Hilfe durchsuchen"}
        className={`border-line bg-surface focus:border-loden focus:ring-loden/20 w-full rounded-md border pr-3 focus:ring-2 focus:outline-none ${large ? "h-13 pl-11 text-[17px]" : "h-9 pl-9 text-[15px]"}`}
      />
    </form>
  );
}

export function WikiHeader() {
  return (
    <header className="border-line/70 bg-paper/90 sticky top-0 z-30 border-b backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-8">
        <Link href="/" className="text-loden flex shrink-0 items-center gap-2.5 font-semibold">
          <Mark />
          <span className="text-ink text-[17px]">
            {platformName()} <span className="text-muted font-normal">Hilfe</span>
          </span>
        </Link>
        <div className="ml-auto hidden w-72 sm:block">
          <WikiSearch />
        </div>
        <a href={rootUrl("/")} className="text-muted hover:text-ink shrink-0 text-[15px] max-sm:ml-auto">
          Zur Startseite
        </a>
      </div>
    </header>
  );
}

/** Section navigation; the current article is marked. */
export function WikiNav({ current, titles }: { current?: string; titles: Record<string, string> }) {
  return (
    <nav aria-label="Hilfe-Themen" className="space-y-6 text-[15px]">
      {WIKI_SECTIONS.map((s) => (
        <div key={s.title}>
          <p className="mb-2 font-semibold">{s.title}</p>
          <ul className="border-line space-y-0.5 border-l">
            {s.slugs.map((slug) => (
              <li key={slug}>
                <Link
                  href={`/${slug}`}
                  aria-current={slug === current ? "page" : undefined}
                  className={`-ml-px block border-l py-1 pl-3 ${slug === current ? "border-loden text-loden font-medium" : "text-muted hover:text-ink border-transparent"}`}
                >
                  {titles[slug]}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
