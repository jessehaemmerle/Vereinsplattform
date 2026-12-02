import { ArrowRight, Bell, BookOpen, Check, DatabaseBackup, KeyRound, Lock, ScrollText, Server, ShieldCheck, Smartphone } from "lucide-react";
import { db } from "@/lib/db";
import { baseDomain, wikiUrl } from "@/lib/hosts";
import { formatEur } from "@/lib/format";
import { formToken } from "@/lib/form-token";
import { getPlatformSettings } from "@/lib/legal";
import { MODULE_LABELS } from "@/lib/modules";
import { ClubFinderForm } from "@/app/club-finder";
import { InquiryForm } from "./inquiry-form";
import { ClubPreview } from "./club-preview";
import { RoleTabs } from "./role-tabs";
import { displayFont } from "./display-font";
import { SiteFooter, SiteHeader } from "./site-chrome";

const DISPLAY = "font-[family-name:var(--font-display)]";
const H2 = `${DISPLAY} text-[32px] leading-[1.1] font-bold tracking-[-0.025em] text-balance sm:text-[44px]`;
const LEAD = "text-muted mt-4 text-lg leading-relaxed text-balance sm:text-xl";
const SECTION = "mx-auto max-w-6xl px-4 sm:px-8";

/** What the platform takes off each function's hands. `shot` is a screenshot from the demo club. */
const ROLES = [
  {
    key: "kassa",
    label: "Kassa",
    lead: "Die Kassa stimmt, ohne dass ihr Belege abtippt.",
    points: [
      ["Kassabuch", "Einnahmen und Ausgaben nach Kategorien. Der Endbestand wird zum Anfangsbestand des nächsten Jahres."],
      ["Beiträge einziehen", "SEPA-Lastschrift als fertige Datei für eure Bank. Das Mandat erteilen die Mitglieder online."],
      ["Kontoauszug einlesen", "Datei aus George oder ELBA hochladen, Zahlungen zu Beiträgen und Rechnungen werden erkannt."],
      ["Rechnungen mit QR-Code", "Fortlaufende Nummern, euer Logo, und bei Verzug geht die Erinnerung von selbst hinaus."],
      ["Budget", "Plan je Kategorie, laufend mit dem Kassabuch verglichen."],
    ],
    shot: { src: "/landing/budget.webp", alt: "Budget: Plan und Ist je Kategorie mit Abweichung", path: "/finanzen/budget" },
    overlay: { src: "/landing/rechnung.webp", alt: "Rechnung als PDF mit Zahlungsinformationen und QR-Code", height: 1347 },
    help: ["kassabuch", "Anleitungen für die Kassa"],
  },
  {
    key: "schrift",
    label: "Schriftführung",
    lead: "Eine Mitgliederliste, die immer stimmt.",
    points: [
      ["Mitglieder", "Suche, Status und Gruppen wie Jugend oder Register. Die Excel-Liste importiert ihr in einem Schritt."],
      ["Online-Beitritt", "Ein Formular für eure Website. Neue Mitglieder nehmt ihr mit einem Klick auf."],
      ["Generalversammlung", "Einladung mit Fristprüfung laut Statuten, Protokoll als PDF, Beschlüsse zum Nachschlagen."],
      ["Rundschreiben", "Jede Person bekommt eine eigene E-Mail, auf Wunsch nur eine Gruppe."],
      ["Inventar", "Wer hat welches Instrument, welche Dress, welchen Schlüssel."],
    ],
    shot: { src: "/landing/mitglieder.webp", alt: "Mitgliederliste mit Status, Funktion und Beitragsstand", path: "/mitglieder" },
    help: ["mitglieder-verwalten", "Anleitungen für die Schriftführung"],
  },
  {
    key: "vorsitz",
    label: "Obfrau und Obmann",
    lead: "Der Überblick, bevor jemand fragt.",
    points: [
      ["Übersicht", "Kassastand, offene Beiträge und was als Nächstes ansteht, auf einer Seite."],
      ["Termine", "Mitglieder sagen am Handy zu oder ab. Danach erfasst ihr die Anwesenheit und wertet sie übers Jahr aus."],
      ["Dienstpläne fürs Fest", "Ausschank, Kassa, Abbau: Mitglieder tragen sich selbst ein und werden am Vortag erinnert."],
      ["Jubiläen und Ehrungen", "Runde Geburtstage und 25 Jahre Mitgliedschaft übersieht niemand mehr."],
      ["Zugänge", "Rollen für den Vorstand, Zwei-Faktor-Anmeldung auf Wunsch verpflichtend."],
    ],
    shot: { src: "/landing/termine.webp", alt: "Termine mit Zusagen und besetzten Helferdiensten", path: "/events" },
    help: ["uebersicht", "Anleitungen für den Vorsitz"],
  },
  {
    key: "pruefung",
    label: "Rechnungsprüfung",
    lead: "Die Kassaprüfung dauert einen Abend, nicht drei.",
    points: [
      ["Eigener Zugang", "Rechnungsprüfer sehen die Bücher, ändern aber nichts daran."],
      ["Abhaken", "Buchung für Buchung als geprüft markieren. Der Fortschritt bleibt gespeichert."],
      ["Rückfragen", "Direkt bei der Buchung stellen, die Kassa antwortet an derselben Stelle."],
      ["Prüfbericht", "Als PDF mit Kassastand, Ergebnis und Empfehlung zur Entlastung für die Generalversammlung."],
      ["Danach gesperrt", "Am geprüften Jahr ändert sich nichts mehr."],
    ],
    shot: { src: "/landing/pruefung.webp", alt: "Rechnungsprüfung: Buchungen eines Jahres mit Prüfstand", path: "/pruefung" },
    help: ["rechnungspruefung", "So läuft die Rechnungsprüfung"],
  },
] as const;

/** Everything in one place, as an index. Slugs link to the guide. */
const INDEX: { title: string; items: [string, string | null][] }[] = [
  {
    title: "Mitglieder",
    items: [
      ["Mitgliederliste und Suche", "mitglieder-verwalten"],
      ["Import aus Excel, Export", "mitglieder-importieren"],
      ["Beitragskategorien", "beitragskategorien"],
      ["Gruppen und Abteilungen", "gruppen"],
      ["Online-Beitritt", "online-beitritt"],
      ["Jubiläen und Ehrungen", "jubilaeen-und-ehrungen"],
      ["Inventar und Verleih", "inventar"],
    ],
  },
  {
    title: "Finanzen",
    items: [
      ["Kassabuch", "kassabuch"],
      ["SEPA-Lastschrift", "lastschrift"],
      ["Kontoauszug-Import", "kontoauszug-import"],
      ["Budget", "budget"],
      ["Jahresabschluss als PDF", "berichte-und-jahresabschluss"],
      ["Rechnungsprüfung", "rechnungspruefung"],
    ],
  },
  {
    title: "Rechnungen",
    items: [
      ["Rechnungen mit QR-Code", "rechnungen-schreiben"],
      ["Beitragsrechnungen", "beitragsrechnungen"],
      ["Automatische Zahlungserinnerung", "zahlungserinnerungen"],
      ["Storno per Stornorechnung", "rechnungen-schreiben"],
      ["Mit oder ohne Umsatzsteuer", "rechnungseinstellungen"],
    ],
  },
  {
    title: "Termine",
    items: [
      ["Kalender-Abo fürs Handy", "termine-und-kalender"],
      ["Zu- und Absagen", "zu-und-absagen"],
      ["Anwesenheit und Statistik", "zu-und-absagen"],
      ["Helfer- und Dienstpläne", "dienstplaene"],
      ["Einladungen per E-Mail", "termine-und-kalender"],
    ],
  },
  {
    title: "Vereinsleben",
    items: [
      ["Generalversammlung und Protokoll", "versammlungen"],
      ["Beschlusssammlung", "versammlungen"],
      ["Rundschreiben mit Vorlagen", "rundschreiben-und-vorlagen"],
      ["Dokumente für Mitglieder", "dokumente"],
      ["Vorstandsnotizen", "notizen"],
    ],
  },
  {
    title: "Für Mitglieder",
    items: [
      ["Eigener Mitgliederbereich", "mitgliederbereich"],
      ["App am Handy", "app-und-benachrichtigungen"],
      ["Benachrichtigungen", "app-und-benachrichtigungen"],
      ["Lastschrift-Mandat online", "lastschrift"],
      ["Kontaktdaten selbst pflegen", "mitgliederbereich"],
    ],
  },
];

const STEPS = [
  { title: "Anfragen", text: "Formular unten ausfüllen. Wir melden uns innerhalb weniger Tage." },
  { title: "Bereich bekommen", text: "Wir richten euren Verein unter eigener Adresse ein. Ihr bekommt einen Einladungslink oder ein Einmal-Passwort." },
  { title: "Loslegen", text: "Farben und Logo wählen, Mitgliederliste aus Excel importieren, Vorstand einladen. Das geht an einem Abend." },
];

const SECURITY = [
  { icon: Server, title: "Daten in der EU", text: "Betrieb auf Servern in der EU, jede Verbindung ist verschlüsselt." },
  { icon: Lock, title: "Jeder Verein für sich", text: "Eigene Adresse, getrennte Zugänge. Niemand sieht Daten eines anderen Vereins." },
  { icon: KeyRound, title: "Zwei-Faktor-Anmeldung", text: "Mit App oder Passkey, für den Vorstand auf Wunsch verpflichtend." },
  { icon: DatabaseBackup, title: "Tägliche Datensicherung", text: "Jede Nacht gesichert, und jede Sicherung wird zur Probe wiederhergestellt." },
  {
    icon: ScrollText,
    title: "Rollen und Protokoll",
    text: "Kassa, Schriftführung und Rechnungsprüfung dürfen nur, was sie brauchen. Änderungen werden protokolliert.",
  },
  { icon: ShieldCheck, title: "DSGVO", text: "Der Auftragsverarbeitungsvertrag ist inklusive, euer Verein bleibt Herr seiner Daten." },
];

const FAQ: [string, string][] = [
  [
    "Brauchen wir dafür technisches Wissen?",
    "Nein. Wir richten euren Bereich ein, ihr bekommt einen Einladungslink oder ein Einmal-Passwort. Die Mitgliederliste importiert ihr aus Excel, und für jede Aufgabe gibt es eine bebilderte Anleitung in der Hilfe.",
  ],
  [
    "Können wir unsere bestehenden Daten übernehmen?",
    "Ja. Mitglieder kommen per CSV-Datei, die ihr aus Excel oder eurer bisherigen Software speichert. Den Anfangsbestand der Kassa tragt ihr einmal ein.",
  ],
  [
    "Funktioniert das auch am Handy?",
    "Ja. Die Plattform läuft im Browser und lässt sich am Handy wie eine App zum Startbildschirm hinzufügen, ganz ohne App Store. Wer will, bekommt Benachrichtigungen zu neuen Terminen.",
  ],
  [
    "Wer ist für die Daten unserer Mitglieder verantwortlich?",
    "Euer Verein bleibt Verantwortlicher im Sinne der DSGVO, wir verarbeiten die Daten in eurem Auftrag. Den Auftragsverarbeitungsvertrag findet ihr unten verlinkt.",
  ],
  [
    "Was passiert, wenn die Lizenz ausläuft?",
    "Ihr werdet 30, 7 und 1 Tag vorher erinnert. Danach bleiben alle Daten lesbar und exportierbar, nur Änderungen sind gesperrt.",
  ],
  [
    "Müssen wir alle Funktionen verwenden?",
    "Nein. Online-Beitritt, Gruppen, Dienstpläne und Ehrungen schaltet ihr nur ein, wenn ihr sie braucht. Was ausgeschaltet ist, taucht im Menü nicht auf.",
  ],
];

function Screenshot({ src, alt, url, className = "" }: { src: string; alt: string; url: string; className?: string }) {
  return (
    <figure className={`overflow-hidden rounded-xl bg-white shadow-[0_30px_60px_-30px_rgba(15,27,70,0.45)] ring-1 ring-[#0c1326]/10 ${className}`}>
      <div className="flex items-center gap-2 border-b border-[#e2e7f1] bg-[#f5f7fc] px-3 py-2">
        <span className="flex gap-1.5" aria-hidden>
          <i className="size-2.5 rounded-full bg-[#d5dbe8]" />
          <i className="size-2.5 rounded-full bg-[#d5dbe8]" />
          <i className="size-2.5 rounded-full bg-[#d5dbe8]" />
        </span>
        <span className="truncate rounded bg-white px-2 py-0.5 text-[12px] text-[#55607a]">{url}</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP, served as static file */}
      <img src={src} alt={alt} width={1600} height={1000} loading="lazy" className="h-auto w-full" />
    </figure>
  );
}

/** One tile of the feature grid: a short claim and a small piece of the real interface. */
function Tile({ title, text, className = "", children }: { title: string; text: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`border-line bg-surface flex flex-col overflow-hidden rounded-3xl border ${className}`}>
      <div className="p-7 pb-0">
        <h3 className={`${DISPLAY} text-xl font-bold tracking-tight`}>{title}</h3>
        <p className="text-muted mt-2 leading-relaxed">{text}</p>
      </div>
      <div className="mt-6 flex flex-1 items-end px-7 pb-7" aria-hidden>
        {children}
      </div>
    </div>
  );
}

const card = "border-line bg-paper w-full rounded-2xl border p-4 text-sm shadow-[0_12px_30px_-18px_rgba(15,27,70,0.35)]";

export async function Landing({ notFound, planId }: { notFound?: boolean; planId?: string }) {
  const [plans, settings] = await Promise.all([
    db.licensePlan.findMany({ where: { publicListed: true, active: true }, orderBy: [{ sortOrder: "asc" }, { priceCents: "asc" }] }),
    getPlatformSettings(),
  ]);
  const domain = baseDomain().replace(/:\d+$/, "");

  return (
    <div className={`site bg-paper text-ink ${displayFont.variable}`}>
      <SiteHeader />
      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          {/* soft light from above and a faint grid that fades out: depth without an image */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 [background:radial-gradient(60%_55%_at_50%_0%,color-mix(in_srgb,var(--loden)_16%,transparent),transparent_70%)]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 [background-image:linear-gradient(to_right,var(--line)_1px,transparent_1px),linear-gradient(to_bottom,var(--line)_1px,transparent_1px)] [mask-image:radial-gradient(70%_60%_at_50%_0%,black,transparent)] [background-size:56px_56px] opacity-60"
          />
          <div className={`${SECTION} relative pt-14 pb-20 text-center sm:pt-20 lg:pb-28`}>
            <a
              href="#neu"
              className="border-line bg-paper/80 text-muted hover:text-ink inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm shadow-sm backdrop-blur"
            >
              <span className="bg-loden rounded-full px-2 py-0.5 text-xs font-semibold text-white">Neu</span>
              Lastschrift, Dienstpläne und Handy-App
              <ArrowRight className="size-3.5" aria-hidden />
            </a>
            <h1
              className={`${DISPLAY} mx-auto mt-6 max-w-4xl text-[40px] leading-[1.05] font-extrabold tracking-[-0.04em] text-balance sm:text-[58px] lg:text-[68px]`}
            >
              Die Vereinsverwaltung, die am Abend fertig wird.
            </h1>
            <p className={`${LEAD} mx-auto max-w-2xl`}>
              Mitglieder, Beiträge, Kassabuch, Rechnungen und Termine an einem Ort. Unter eurer eigenen Adresse, in den Farben eures Vereins und am Handy als
              App.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <a
                href="#anfrage"
                className="bg-loden hover:bg-loden-strong inline-flex h-12 items-center gap-2 rounded-full px-7 font-semibold text-white shadow-[0_10px_24px_-10px_var(--loden)]"
              >
                Zugang anfragen <ArrowRight className="size-4" aria-hidden />
              </a>
              <a href="#funktionen" className="border-line bg-paper hover:border-loden inline-flex h-12 items-center rounded-full border px-7 font-medium">
                Funktionen ansehen
              </a>
            </div>
            <p className="text-muted mt-5 text-sm">Für alle, die Vereinsarbeit ehrenamtlich neben dem Beruf machen.</p>

            <div className="relative mx-auto mt-12 max-w-4xl text-left sm:mt-14">
              <div
                aria-hidden
                className="absolute inset-x-6 -top-8 -bottom-4 rounded-[3rem] bg-[linear-gradient(100deg,#5b7cff_0%,#7ad3ff_50%,#8b7bff_100%)] opacity-35 blur-3xl"
              />
              <div className="relative">
                <ClubPreview domain={domain} />
              </div>
            </div>
          </div>
        </section>

        {/* Facts */}
        <section className="border-line border-y">
          <ul className={`${SECTION} text-muted flex flex-wrap justify-center gap-x-10 gap-y-3 py-6 text-sm`}>
            {(
              [
                [Server, "Server in der EU"],
                [KeyRound, "Zwei-Faktor-Anmeldung"],
                [ShieldCheck, "DSGVO-Auftragsverarbeitung"],
                [DatabaseBackup, "Tägliche Datensicherung"],
                [Smartphone, "Als App am Handy"],
              ] as const
            ).map(([Icon, label]) => (
              <li key={label} className="flex items-center gap-2">
                <Icon className="text-loden size-4" aria-hidden /> {label}
              </li>
            ))}
          </ul>
        </section>

        {/* By function in the club */}
        <section id="funktionen" className={`${SECTION} scroll-mt-16 py-20 lg:py-28`}>
          <div className="mx-auto max-w-3xl text-center">
            <h2 className={H2}>Für jede Aufgabe im Vorstand.</h2>
            <p className={LEAD}>Wählt eure Funktion und seht, was euch die Plattform abnimmt.</p>
          </div>
          <div className="mt-10">
            <RoleTabs
              label="Funktion im Verein"
              tabs={ROLES.map((r) => ({
                key: r.key,
                label: r.label,
                panel: (
                  <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
                    <div>
                      <p className={`${DISPLAY} text-2xl leading-snug font-bold tracking-tight sm:text-[28px]`}>{r.lead}</p>
                      <dl className="mt-7 space-y-5">
                        {r.points.map(([title, text]) => (
                          <div key={title} className="flex gap-3.5">
                            <span className="bg-loden-soft text-loden mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full">
                              <Check className="size-3.5" strokeWidth={3} aria-hidden />
                            </span>
                            <div>
                              <dt className="font-semibold">{title}</dt>
                              <dd className="text-muted leading-relaxed">{text}</dd>
                            </div>
                          </div>
                        ))}
                      </dl>
                      <a href={wikiUrl(`/${r.help[0]}`)} className="text-loden mt-7 inline-flex items-center gap-1.5 font-medium hover:underline">
                        {r.help[1]} <ArrowRight className="size-4" aria-hidden />
                      </a>
                    </div>
                    <div className="bg-loden-soft relative rounded-3xl p-5 sm:p-8">
                      <Screenshot src={r.shot.src} alt={r.shot.alt} url={`musikverein-gruenbach.${domain}${r.shot.path}`} />
                      {"overlay" in r && (
                        <figure className="absolute -right-2 -bottom-6 hidden w-[36%] overflow-hidden rounded-xl bg-white shadow-[0_24px_60px_-24px_rgba(15,27,70,0.6)] ring-1 ring-[#0c1326]/10 sm:block lg:-right-6">
                          {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP, served as static file */}
                          <img src={r.overlay.src} alt={r.overlay.alt} width={1600} height={r.overlay.height} loading="lazy" className="h-auto w-full" />
                        </figure>
                      )}
                    </div>
                  </div>
                ),
              }))}
            />
          </div>
        </section>

        {/* What is new: feature grid with pieces of the interface */}
        <section id="neu" className="bg-surface border-line scroll-mt-16 border-y">
          <div className={`${SECTION} py-20 lg:py-28`}>
            <div className="mx-auto max-w-3xl text-center">
              <h2 className={H2}>Weniger Zettel, weniger Nachtelefonieren.</h2>
              <p className={LEAD}>Was im Vereinsalltag am meisten Zeit kostet, erledigt sich hier fast von selbst.</p>
            </div>
            <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              <Tile
                className="bg-paper lg:col-span-2"
                title="Beiträge einziehen statt nachlaufen"
                text="Mitglieder erteilen das SEPA-Mandat online. Ihr erstellt die Lastschrift-Datei für eure Bank mit einem Klick."
              >
                <div className={card}>
                  {(
                    [
                      ["Anna Gruber", "€ 40,00", "Mandat aktiv"],
                      ["Thomas Berger", "€ 40,00", "Mandat aktiv"],
                      ["Sophie Bauer", "€ 25,00", "Mandat aktiv"],
                    ] as const
                  ).map(([name, amount, state]) => (
                    <div key={name} className="border-line flex items-center justify-between gap-3 border-b py-2 last:border-0">
                      <span className="font-medium">{name}</span>
                      <span className="text-muted ml-auto hidden sm:block">{state}</span>
                      <span className="w-16 text-right font-medium">{amount}</span>
                    </div>
                  ))}
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-muted">3 Einzüge, € 105,00</span>
                    <span className="bg-loden rounded-full px-3 py-1.5 text-xs font-semibold text-white">Datei für die Bank erstellen</span>
                  </div>
                </div>
              </Tile>
              <Tile
                className="bg-paper"
                title="Kontoauszug einlesen"
                text="Datei aus dem Online-Banking hochladen. Zahlungen werden den Beiträgen und Rechnungen zugeordnet."
              >
                <div className={`${card} space-y-2`}>
                  {(
                    [
                      ["Beitrag Lukas Moser", "+ € 25,00"],
                      ["RE-2026-0002 Gemeinde", "+ € 481,00"],
                    ] as const
                  ).map(([what, amount]) => (
                    <div key={what} className="flex items-center gap-2">
                      <span className="bg-ok-soft text-ok flex size-5 shrink-0 items-center justify-center rounded-full">
                        <Check className="size-3" strokeWidth={3} />
                      </span>
                      <span className="truncate">{what}</span>
                      <span className="text-ok ml-auto font-medium whitespace-nowrap">{amount}</span>
                    </div>
                  ))}
                  <p className="text-muted pt-1 text-xs">2 Zahlungen erkannt</p>
                </div>
              </Tile>
              <Tile
                className="bg-paper"
                title="Dienstpläne fürs Fest"
                text="Ausschank, Kassa, Abbau: Mitglieder tragen sich selbst ein und werden am Vortag erinnert."
              >
                <div className={`${card} space-y-3`}>
                  {(
                    [
                      ["Ausschank", 2, 3],
                      ["Kassa", 2, 2],
                      ["Abbau", 1, 4],
                    ] as const
                  ).map(([name, filled, slots]) => (
                    <div key={name}>
                      <div className="flex justify-between">
                        <span className="font-medium">{name}</span>
                        <span className="text-muted">
                          {filled} von {slots}
                        </span>
                      </div>
                      <div className="bg-line mt-1.5 h-1.5 overflow-hidden rounded-full">
                        <div className={filled === slots ? "bg-ok h-full" : "bg-loden h-full"} style={{ width: `${(filled / slots) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              </Tile>
              <Tile className="bg-paper" title="Zu- und Absagen" text="Mitglieder antworten am Handy. Ihr seht, wer kommt, und erfasst danach die Anwesenheit.">
                <div className={card}>
                  <p className="font-medium">Gesamtprobe, Fr. 20:00</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs font-medium">
                    <span className="bg-ok-soft text-ok rounded-full px-3 py-1.5">Ich komme · 18</span>
                    <span className="bg-surface text-muted rounded-full px-3 py-1.5">Vielleicht · 3</span>
                    <span className="bg-danger-soft text-danger rounded-full px-3 py-1.5">Absage · 2</span>
                  </div>
                </div>
              </Tile>
              <Tile className="bg-paper" title="Online-Beitritt" text="Ein Formular für eure Website. Neue Mitglieder nehmt ihr mit einem Klick auf.">
                <div className={card}>
                  <div className="flex items-center gap-3">
                    <span className="bg-loden-soft text-loden flex size-9 shrink-0 items-center justify-center rounded-full text-xs font-bold">PN</span>
                    <div className="min-w-0">
                      <p className="truncate font-medium">Paul Neumann</p>
                      <p className="text-muted truncate text-xs">„Ich spiele seit drei Jahren Posaune.“</p>
                    </div>
                  </div>
                  <span className="bg-loden mt-3 inline-block rounded-full px-3 py-1.5 text-xs font-semibold text-white">Als Mitglied aufnehmen</span>
                </div>
              </Tile>
            </div>
          </div>
        </section>

        {/* Members: the app */}
        <section className={`${SECTION} py-20 lg:py-28`}>
          <div className="relative overflow-hidden rounded-[2rem] bg-[linear-gradient(135deg,var(--loden-soft),color-mix(in_srgb,var(--loden)_14%,var(--paper)))] px-6 py-14 sm:px-12 lg:px-16 lg:py-20">
            <div className="grid grid-cols-1 items-center gap-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
              <div className="relative mx-auto w-full max-w-[280px]">
                <figure className="overflow-hidden rounded-[2.4rem] border-[10px] border-[#0c1326] bg-white shadow-[0_40px_80px_-36px_rgba(15,27,70,0.7)]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP, served as static file */}
                  <img
                    src="/landing/app-mitglied.webp"
                    alt="Mitgliederbereich am Handy mit Beitragsstand und nächsten Terminen"
                    width={780}
                    height={1600}
                    loading="lazy"
                    className="h-auto w-full"
                  />
                </figure>
                <div
                  className="bg-paper/95 border-line absolute top-14 -right-3 flex w-[240px] gap-3 rounded-2xl border p-3 text-sm shadow-[0_18px_40px_-18px_rgba(15,27,70,0.55)] backdrop-blur sm:-right-28"
                  aria-hidden
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#7a1f2b] text-white">
                    <Bell className="size-4" />
                  </span>
                  <span>
                    <span className="block font-semibold">Neuer Termin: Gesamtprobe</span>
                    <span className="text-muted block">Fr., 20:00, Probelokal. Bitte zu- oder absagen.</span>
                  </span>
                </div>
              </div>
              <div>
                <h2 className={H2}>Der Verein in der Hosentasche.</h2>
                <p className={LEAD}>
                  Mitglieder holen sich den eigenen Bereich als App aufs Handy. Einen App Store braucht es dafür nicht: Seite öffnen, zum Startbildschirm
                  hinzufügen, fertig.
                </p>
                <ul className="mt-7 space-y-3.5">
                  {[
                    "Zu Terminen zu- oder absagen",
                    "Für Helferdienste beim Fest eintragen",
                    "Beitragsstand sehen und das Lastschrift-Mandat erteilen",
                    "Benachrichtigung bei neuen Terminen und Rundschreiben",
                    "Freigegebene Dokumente und ausgeliehenes Inventar",
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-3.5">
                      <span className="bg-paper text-loden mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full">
                        <Check className="size-3.5" strokeWidth={3} aria-hidden />
                      </span>
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Everything, as an index */}
        <section className={`${SECTION} pb-20 lg:pb-28`}>
          <div className="mx-auto max-w-3xl text-center">
            <h2 className={H2}>Alles dabei, nichts zum Dazukaufen.</h2>
            <p className={LEAD}>Jeder Punkt führt zur bebilderten Anleitung.</p>
          </div>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {INDEX.map((group) => (
              <div key={group.title} className="border-line rounded-3xl border p-7">
                <h3 className={`${DISPLAY} text-lg font-bold tracking-tight`}>{group.title}</h3>
                <ul className="text-muted mt-4 space-y-2">
                  {group.items.map(([label, slug]) => (
                    <li key={label}>
                      {slug ? (
                        <a href={wikiUrl(`/${slug}`)} className="hover:text-loden">
                          {label}
                        </a>
                      ) : (
                        label
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* Security */}
        <section id="sicherheit" className={`${SECTION} scroll-mt-16 pb-20 lg:pb-28`}>
          <div className="bg-rail text-rail-ink relative overflow-hidden rounded-[2rem] px-6 py-14 sm:px-12 lg:px-16 lg:py-20">
            <div
              aria-hidden
              className="pointer-events-none absolute -top-40 right-0 size-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(91,124,255,0.35),transparent)]"
            />
            <h2 className={`${H2} relative max-w-3xl text-white`}>Mitgliederdaten gehören nicht in eine Excel-Datei im E-Mail-Postfach.</h2>
            <div className="relative mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {SECURITY.map((s) => (
                <div key={s.title}>
                  <span className="flex size-11 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                    <s.icon className="size-5 text-[#9fb4ff]" aria-hidden />
                  </span>
                  <h3 className="mt-4 font-semibold text-white">{s.title}</h3>
                  <p className="text-rail-ink/75 mt-1.5 leading-relaxed">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Getting started: a real sequence */}
        <section className={`${SECTION} pb-20 lg:pb-28`}>
          <div className="mx-auto max-w-3xl text-center">
            <h2 className={H2}>In drei Schritten startklar.</h2>
          </div>
          <ol className="mt-12 grid gap-5 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="bg-surface border-line rounded-3xl border p-7">
                <span className={`${DISPLAY} bg-loden flex size-10 items-center justify-center rounded-full font-bold text-white`} aria-hidden>
                  {i + 1}
                </span>
                <h3 className={`${DISPLAY} mt-5 text-xl font-bold tracking-tight`}>{step.title}</h3>
                <p className="text-muted mt-2 leading-relaxed">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Pricing */}
        <section id="preise" className="bg-surface border-line scroll-mt-16 border-y">
          <div className={`${SECTION} py-20 lg:py-28`}>
            <div className="mx-auto max-w-3xl text-center">
              <h2 className={H2}>Ein Preis pro Verein.</h2>
              <p className={LEAD}>Im Jahr, unabhängig davon, wie viele aus dem Vorstand mitarbeiten. Alle Preise inklusive Umsatzsteuer.</p>
            </div>
            {plans.length === 0 ? (
              <p className="mt-10 text-center text-lg">Die Preise richten sich nach der Größe eures Vereins. Fragt uns einfach an.</p>
            ) : (
              <div className="mt-12 grid items-stretch gap-5 md:grid-cols-2 lg:grid-cols-3">
                {plans.map((p) => {
                  const hi = p.highlighted;
                  return (
                    <div
                      key={p.id}
                      className={`bg-paper relative flex flex-col rounded-3xl p-8 ${hi ? "ring-loden shadow-[0_30px_60px_-30px_var(--loden)] ring-2" : "border-line border"}`}
                    >
                      {hi && <span className="bg-loden absolute -top-3 left-8 rounded-full px-3 py-1 text-xs font-semibold text-white">Empfohlen</span>}
                      <p className={`${DISPLAY} text-xl font-bold tracking-tight`}>{p.name}</p>
                      {p.description && <p className="text-muted mt-1 text-sm">{p.description}</p>}
                      <p className="mt-6">
                        {p.priceCents == null ? (
                          <span className={`${DISPLAY} text-4xl font-extrabold tracking-tight`}>auf Anfrage</span>
                        ) : (
                          <>
                            <span className={`${DISPLAY} text-5xl leading-none font-extrabold tracking-tight`}>
                              {formatEur(p.priceCents / 100).replace(",00", "")}
                            </span>
                            <span className="text-muted"> / Jahr</span>
                          </>
                        )}
                      </p>
                      <ul className="mt-7 flex-1 space-y-3 text-[15px]">
                        {[
                          p.maxMembers ? `bis ${p.maxMembers} Mitglieder` : "unbegrenzt viele Mitglieder",
                          p.maxUsers ? `${p.maxUsers} Vorstandszugänge` : "unbegrenzt viele Vorstandszugänge",
                          p.modules.map((m) => MODULE_LABELS[m]).join(", "),
                          "Eigene Adresse und Erscheinungsbild",
                        ].map((line) => (
                          <li key={line} className="flex gap-3">
                            <Check className="text-loden mt-0.5 size-4 shrink-0" strokeWidth={3} aria-hidden /> {line}
                          </li>
                        ))}
                      </ul>
                      <a
                        href={`/?paket=${p.id}#anfrage`}
                        className={`mt-8 inline-flex h-11 items-center justify-center rounded-full px-5 font-semibold ${
                          hi ? "bg-loden hover:bg-loden-strong text-white" : "border-line hover:border-loden border"
                        }`}
                      >
                        {p.name} anfragen
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* FAQ */}
        <section id="fragen" className={`${SECTION} scroll-mt-16 py-20 lg:py-28`}>
          <div className="grid gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
            <div>
              <h2 className={H2}>Häufige Fragen</h2>
              <div className="mt-8 space-y-3">
                {FAQ.map(([q, a]) => (
                  <details key={q} className="border-line group rounded-2xl border px-6 py-4 open:bg-[var(--surface)]">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-lg font-medium">
                      {q}
                      <span className="text-loden text-2xl transition-transform group-open:rotate-45" aria-hidden>
                        +
                      </span>
                    </summary>
                    <p className="text-muted mt-3 max-w-2xl leading-relaxed">{a}</p>
                  </details>
                ))}
              </div>
            </div>
            <aside className="bg-loden-soft h-fit rounded-3xl p-8">
              <span className="bg-paper text-loden flex size-11 items-center justify-center rounded-xl">
                <BookOpen className="size-5" aria-hidden />
              </span>
              <h2 className={`${DISPLAY} mt-5 text-xl font-bold tracking-tight`}>Anleitungen für jede Aufgabe</h2>
              <p className="text-muted mt-2 leading-relaxed">Schritt für Schritt und mit Bildern, für Vorstand und Mitglieder, öffentlich lesbar.</p>
              <ul className="mt-5 space-y-2">
                {(
                  [
                    ["erste-schritte", "Erste Schritte für den Vorstand"],
                    ["mitglieder-importieren", "Mitgliederliste aus Excel übernehmen"],
                    ["beitragsrechnungen", "Beiträge vorschreiben"],
                    ["mitgliederbereich", "Was Mitglieder sehen"],
                  ] as const
                ).map(([slug, label]) => (
                  <li key={slug}>
                    <a href={wikiUrl(`/${slug}`)} className="text-loden underline-offset-4 hover:underline">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
              <a href={wikiUrl("/")} className="bg-loden hover:bg-loden-strong mt-6 inline-flex h-10 items-center rounded-full px-5 font-medium text-white">
                Zur Hilfe
              </a>
            </aside>
          </div>
        </section>

        {/* Inquiry + login, as the closing band */}
        <section className={`${SECTION} pb-20 lg:pb-28`}>
          <div className="bg-surface border-line grid grid-cols-1 gap-10 rounded-[2rem] border p-6 sm:p-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:p-14">
            <div id="anfrage" className="scroll-mt-24">
              <h2 className={H2}>Zugang für euren Verein anfragen</h2>
              <p className={`${LEAD} mb-8 max-w-xl`}>
                Wir melden uns innerhalb weniger Tage, richten euren Bereich ein und helfen beim Import der Mitgliederliste.
              </p>
              <InquiryForm token={formToken()} plans={plans.map((p) => ({ id: p.id, name: p.name }))} planId={planId} />
            </div>
            <aside id="anmelden" className="border-line bg-paper h-fit scroll-mt-24 rounded-3xl border p-7">
              <h2 className={`${DISPLAY} text-xl font-bold tracking-tight`}>Schon dabei?</h2>
              <p className="text-muted mt-1 mb-5 text-sm">Gib die Adresse eures Vereins ein, wir bringen dich zur Anmeldung.</p>
              <ClubFinderForm notFound={notFound} />
              {settings.email && (
                <p className="text-muted mt-6 text-sm">
                  Fragen? Schreib an{" "}
                  <a href={`mailto:${settings.email}`} className="text-loden hover:underline">
                    {settings.email}
                  </a>
                  .
                </p>
              )}
            </aside>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
