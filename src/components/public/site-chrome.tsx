import Link from "next/link";
import { platformName } from "@/lib/platform";
import { getPlatformSettings } from "@/lib/legal";
import { rootUrl, wikiUrl } from "@/lib/hosts";

/** Small round mark: concentric rings, the motif of the login pages. */
export function Mark({ className = "size-7", ring = "var(--paper)" }: { className?: string; ring?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <circle cx="16" cy="16" r="15" fill="currentColor" />
      <circle cx="16" cy="16" r="9.5" fill="none" stroke={ring} strokeWidth="2" />
      <circle cx="16" cy="16" r="4" fill={ring} />
    </svg>
  );
}

/** `dark`: for pages that open with a dark band (landing page) – the header then belongs to that band. */
export function SiteHeader({ dark = false }: { dark?: boolean }) {
  const link = dark ? "hover:text-white" : "hover:text-ink";
  return (
    <header className={`sticky top-0 z-30 border-b backdrop-blur ${dark ? "bg-rail/95 text-rail-ink border-white/10" : "border-line/70 bg-paper/90"}`}>
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-8">
        <Link href={rootUrl("/")} className={`flex items-center gap-2.5 font-semibold ${dark ? "text-white" : "text-loden"}`}>
          <Mark ring={dark ? "var(--rail)" : undefined} />
          <span className={`text-[17px] ${dark ? "text-white" : "text-ink"}`}>{platformName()}</span>
        </Link>
        <nav aria-label="Seitennavigation" className={`hidden items-center gap-7 text-[15px] md:flex ${dark ? "text-rail-ink/80" : "text-muted"}`}>
          <a href={rootUrl("/#funktionen")} className={link}>
            Funktionen
          </a>
          <a href={rootUrl("/#preise")} className={link}>
            Preise
          </a>
          <a href={rootUrl("/#sicherheit")} className={link}>
            Sicherheit
          </a>
          <a href={rootUrl("/#fragen")} className={link}>
            Fragen
          </a>
          <a href={wikiUrl("/")} className={link}>
            Hilfe
          </a>
        </nav>
        <div className="flex items-center gap-2">
          <a
            href={rootUrl("/#anmelden")}
            className={`hidden px-3 text-[15px] sm:block ${dark ? "text-rail-ink hover:text-white" : "text-ink hover:text-loden"}`}
          >
            Anmelden
          </a>
          <a
            href={rootUrl("/#anfrage")}
            className={`inline-flex h-9 items-center rounded-md px-4 text-[15px] font-medium ${
              dark ? "text-rail bg-white hover:bg-white/90" : "bg-loden hover:bg-loden-strong text-white"
            }`}
          >
            Zugang anfragen
          </a>
        </div>
      </div>
    </header>
  );
}

export async function SiteFooter() {
  const s = await getPlatformSettings();
  const links: [string, string][] = [
    ["/impressum", "Impressum"],
    ["/datenschutz", "Datenschutz"],
    ["/nutzungsbedingungen", "Nutzungsbedingungen"],
    ["/auftragsverarbeitung", "Auftragsverarbeitung"],
  ];
  return (
    <footer className="border-line bg-surface border-t">
      <div className="text-muted mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p className="flex items-center gap-2">
          <Mark className="text-loden size-5" />© {new Date().getFullYear()} {s.operatorName || platformName()}
        </p>
        <nav aria-label="Rechtliches und Hilfe" className="flex flex-wrap gap-x-6 gap-y-2">
          <a href={wikiUrl("/")} className="hover:text-ink">
            Hilfe und Anleitungen
          </a>
          {links.map(([href, label]) => (
            <Link key={href} href={rootUrl(href)} className="hover:text-ink">
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}
