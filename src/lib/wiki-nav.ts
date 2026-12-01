/**
 * Structure of the user guide (wiki.<domain>). Each slug is a Markdown file in content/wiki/<slug>.md.
 * Pure data, shared by the wiki pages and the in-app help links.
 */
export type WikiSection = { title: string; slugs: string[] };

export const WIKI_SECTIONS: WikiSection[] = [
  { title: "Erste Schritte", slugs: ["erste-schritte", "anmelden", "zwei-faktor-anmeldung", "rollen-und-rechte", "uebersicht"] },
  {
    title: "Mitglieder",
    slugs: [
      "mitglieder-verwalten",
      "mitglieder-importieren",
      "beitraege",
      "beitragskategorien",
      "online-beitritt",
      "gruppen",
      "jubilaeen-und-ehrungen",
      "mitgliederbereich",
      "app-und-benachrichtigungen",
      "inventar",
    ],
  },
  { title: "Finanzen", slugs: ["kassabuch", "budget", "kontoauszug-import", "lastschrift", "berichte-und-jahresabschluss", "rechnungspruefung"] },
  { title: "Rechnungen", slugs: ["rechnungen-schreiben", "beitragsrechnungen", "rechnungseinstellungen", "zahlungserinnerungen", "rechnungen-der-plattform"] },
  {
    title: "Termine und Kommunikation",
    slugs: ["termine-und-kalender", "zu-und-absagen", "dienstplaene", "versammlungen", "rundschreiben-und-vorlagen", "dokumente", "notizen"],
  },
  { title: "Einstellungen", slugs: ["vereinsdaten-und-zugaenge", "zusatzfunktionen", "erscheinungsbild", "lizenz"] },
  { title: "Hilfe", slugs: ["haeufige-fragen"] },
];

export const WIKI_SLUGS = WIKI_SECTIONS.flatMap((s) => s.slugs);

/** In-app path → guide article. The most specific prefix wins. */
const HELP_FOR_PATH: [string, string][] = [
  ["/dashboard", "uebersicht"],
  ["/mitglieder/import", "mitglieder-importieren"],
  ["/mitglieder/beitragskategorien", "beitragskategorien"],
  ["/mitglieder/antraege", "online-beitritt"],
  ["/mitglieder/gruppen", "gruppen"],
  ["/mitglieder/jubilaeen", "jubilaeen-und-ehrungen"],
  ["/finanzen/budget", "budget"],
  ["/pruefung", "rechnungspruefung"],
  ["/beitreten", "online-beitritt"],
  ["/inventar", "inventar"],
  ["/finanzen/lastschrift", "lastschrift"],
  ["/finanzen/kontoauszug", "kontoauszug-import"],
  ["/events/statistik", "zu-und-absagen"],
  ["/versammlungen", "versammlungen"],
  ["/mitglieder", "mitglieder-verwalten"],
  ["/finanzen", "kassabuch"],
  ["/rechnungen/beitraege", "beitragsrechnungen"],
  ["/rechnungen/einstellungen", "rechnungseinstellungen"],
  ["/rechnungen", "rechnungen-schreiben"],
  ["/events", "termine-und-kalender"],
  ["/nachrichten", "rundschreiben-und-vorlagen"],
  ["/dokumente", "dokumente"],
  ["/notizen", "notizen"],
  ["/einstellungen", "vereinsdaten-und-zugaenge"],
  ["/mein-bereich", "mitgliederbereich"],
  ["/sicherheit", "zwei-faktor-anmeldung"],
  ["/login", "anmelden"],
  ["/registrieren", "mitgliederbereich"],
  ["/passwort", "anmelden"],
];

export function helpSlugFor(pathname: string): string | null {
  const match = HELP_FOR_PATH.filter(([prefix]) => pathname === prefix || pathname.startsWith(prefix + "/") || pathname.startsWith(prefix + "-")).sort(
    (a, b) => b[0].length - a[0].length,
  )[0];
  return match?.[1] ?? null;
}
