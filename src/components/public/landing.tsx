import { BookOpen, Check, ChevronDown, DatabaseBackup, KeyRound, Lock, ScrollText, Server, ShieldCheck, Smartphone } from "lucide-react";
import { db } from "@/lib/db";
import { cn } from "@/lib/cn";
import { baseDomain, wikiUrl } from "@/lib/hosts";
import { formatEur } from "@/lib/format";
import { formToken } from "@/lib/form-token";
import { getPlatformSettings } from "@/lib/legal";
import { MODULE_LABELS } from "@/lib/modules";
import { buttonClass } from "@/components/ui/button";
import { ClubFinderForm } from "@/app/club-finder";
import { InquiryForm } from "./inquiry-form";
import { ClubPreview } from "./club-preview";
import { RoleTabs } from "./role-tabs";
import { Rings, SiteFooter, SiteHeader } from "./site-chrome";

/*
 * The public page wears the app's own clothes: its colours (loden, brass, paper), its typeface, and its shapes –
 * panels with a title bar, lines between rows, square-ish buttons. The opening is split like the login page.
 * What visitors see here is what they get after signing in.
 */
const H2 = "text-[28px] leading-[1.15] font-semibold tracking-[-0.02em] text-balance sm:text-[36px]";
const LEAD = "text-muted mt-3 max-w-2xl text-lg leading-relaxed";
const SECTION = "mx-auto max-w-6xl px-4 sm:px-8";
const BIG = "h-12 px-6 text-base";
const LINK = "text-loden underline-offset-4 hover:underline";
/** lifts a figure off the page the way the guide's screenshots are lifted */
const LIFT = "shadow-[0_18px_40px_-26px_rgb(24_33_28/0.45)]";

/** What the platform takes off each function's hands. `shot` is a screenshot from the demo club. */
const ROLES = [
  {
    key: "kassa",
    label: "Kassa",
    lead: "Die Kassa stimmt, ohne dass ihr Belege abtippt.",
    points: [
      ["Kassabuch", "Einnahmen und Ausgaben nach Kategorien. Der Endbestand wird zum Anfangsbestand des nächsten Jahres."],
      ["Beiträge buchen", "Mit dem Datum, an dem das Geld gekommen ist. Das Beitragsjahr schließt ihr ab, wenn alles gebucht ist, nicht der Kalender."],
      [
        "Beiträge einziehen",
        "SEPA-Lastschrift als fertige Datei für eure Bank. Das Mandat erteilen die Mitglieder online, eine Rücklastschrift ist mit einem Klick gebucht.",
      ],
      [
        "Kontoauszug einlesen",
        "Datei aus George oder ELBA hochladen. Zahlungen zu Beiträgen und Rechnungen werden erkannt, Einzüge und Rücklastschriften auch.",
      ],
      ["Rechnungen mit QR-Code", "Fortlaufende Nummern, euer Logo, und bei Verzug geht die Erinnerung von selbst hinaus."],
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
      [
        "Rundschreiben",
        "Jede Person bekommt eine eigene E-Mail. Das Versandprotokoll zeigt, bei wem es nicht geklappt hat, und nur dorthin geht der zweite Versuch.",
      ],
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
      [
        "Termine",
        "Mitglieder sagen am Handy zu oder ab und haben die Termine über ihren eigenen Kalender-Link am Handy. Die Anwesenheit wertet ihr übers Jahr aus.",
      ],
      ["Dienstpläne fürs Fest", "Ausschank, Kassa, Abbau: Mitglieder tragen sich selbst ein und werden am Vortag erinnert."],
      ["Jubiläen und Ehrungen", "Runde Geburtstage und 25 Jahre Mitgliedschaft übersieht niemand mehr."],
      [
        "Zugänge",
        "Rollen für den Vorstand, Zwei-Faktor-Anmeldung auf Wunsch verpflichtend. Vereins-Admins sind gleichgestellt, niemand kann den anderen aussperren.",
      ],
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
      ["Beiträge und Beitragsjahr", "beitraege"],
      ["Beitragskategorien", "beitragskategorien"],
      ["Gruppen und Abteilungen", "gruppen"],
      ["Online-Beitritt", "online-beitritt"],
      ["Jubiläen und Ehrungen", "jubilaeen-und-ehrungen"],
      ["Geburtstagsgrüße per E-Mail", "vereinsdaten-und-zugaenge"],
      ["Inventar und Verleih", "inventar"],
    ],
  },
  {
    title: "Finanzen",
    items: [
      ["Kassabuch", "kassabuch"],
      ["SEPA-Lastschrift und Rücklastschrift", "lastschrift"],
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
      ["Persönlicher Kalender-Link fürs Handy", "termine-und-kalender"],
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
      ["Versandprotokoll je Empfänger", "rundschreiben-und-vorlagen"],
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
    <figure className={cn("border-line bg-surface overflow-hidden rounded-lg border", LIFT, className)}>
      <div className="border-line bg-paper flex items-center gap-2 border-b px-3 py-2">
        <span className="flex gap-1.5" aria-hidden>
          <i className="bg-line size-2.5 rounded-full" />
          <i className="bg-line size-2.5 rounded-full" />
          <i className="bg-line size-2.5 rounded-full" />
        </span>
        <span className="bg-surface text-muted truncate rounded px-2 py-0.5 text-[12px]">{url}</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP, served as static file */}
      <img src={src} alt={alt} width={1600} height={1000} loading="lazy" className="h-auto w-full" />
    </figure>
  );
}

/** One tile of the feature grid, built like a panel of the app: title bar, a short claim, a small piece of the interface. */
function Tile({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="border-line bg-paper flex flex-col rounded-lg border">
      <header className="border-line border-b px-5 py-3">
        <h3 className="font-semibold">{title}</h3>
      </header>
      <div className="flex flex-1 flex-col p-5">
        <p className="text-muted leading-relaxed">{text}</p>
        <div className="mt-5 flex flex-1 items-end" aria-hidden>
          {children}
        </div>
      </div>
    </section>
  );
}

const card = "border-line bg-surface w-full rounded-md border p-4 text-sm";
const miniButton = "bg-loden dark:text-paper rounded-md px-3 py-1.5 text-xs font-medium text-white";
const badge = "inline-flex items-center rounded px-2 py-0.5 text-xs font-medium";

export async function Landing({ notFound, planId }: { notFound?: boolean; planId?: string }) {
  const [plans, settings] = await Promise.all([
    db.licensePlan.findMany({ where: { publicListed: true, active: true }, orderBy: [{ sortOrder: "asc" }, { priceCents: "asc" }] }),
    getPlatformSettings(),
  ]);
  const domain = baseDomain().replace(/:\d+$/, "");

  return (
    <div className="bg-paper text-ink">
      <SiteHeader />
      <main>
        {/* Opening, split like the login page: the dark panel says what it is, the light one lets visitors try it */}
        <section className="border-line border-b lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="bg-rail text-rail-ink relative overflow-hidden">
            <Rings className="text-rail-ink/[0.07] absolute -right-28 -bottom-32 size-[480px]" />
            <div className="relative mx-auto flex h-full w-full max-w-6xl flex-col justify-center px-4 py-14 sm:px-8 sm:py-20 lg:mr-0 lg:max-w-[30rem] lg:py-24 lg:pr-10">
              <h1 className="text-[36px] leading-[1.06] font-semibold tracking-[-0.03em] text-balance text-white sm:text-[50px] lg:text-[34px] xl:text-[38px]">
                Die Vereinsverwaltung, die am Abend fertig wird.
              </h1>
              <p className="text-rail-ink/80 mt-5 max-w-lg text-lg leading-relaxed">
                Mitglieder, Beiträge, Kassabuch, Rechnungen und Termine an einem Ort. Unter eurer eigenen Adresse, in den Farben eures Vereins und am Handy als
                App.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <a href="#anfrage" className={cn(buttonClass("primary"), BIG, "bg-white text-[#1f3f2f] hover:bg-[#e3ece5] dark:text-[#1f3f2f]")}>
                  Zugang anfragen
                </a>
                <a
                  href="#funktionen"
                  className="inline-flex h-12 items-center rounded-md border border-white/30 px-6 font-medium text-white transition-colors hover:bg-white/10"
                >
                  Funktionen ansehen
                </a>
              </div>
              <p className="text-rail-ink/60 mt-6 text-sm">Für alle, die Vereinsarbeit ehrenamtlich neben dem Beruf machen.</p>
            </div>
          </div>
          <div className="flex items-center">
            <div className="mx-auto w-full max-w-6xl px-4 py-10 sm:px-8 lg:ml-0 lg:max-w-[42rem] lg:py-16 lg:pl-12">
              <ClubPreview domain={domain} />
            </div>
          </div>
        </section>

        {/* Facts */}
        <section className="bg-surface border-line border-b">
          <ul className={`${SECTION} text-muted flex flex-wrap gap-x-10 gap-y-3 py-5 text-sm`}>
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
        <section id="funktionen" className={`${SECTION} scroll-mt-16 py-16 lg:py-24`}>
          <h2 className={H2}>Für jede Aufgabe im Vorstand.</h2>
          <p className={LEAD}>Wählt eure Funktion und seht, was euch die Plattform abnimmt.</p>
          <div className="mt-8">
            <RoleTabs
              label="Funktion im Verein"
              tabs={ROLES.map((r) => ({
                key: r.key,
                label: r.label,
                panel: (
                  <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
                    <div>
                      <p className="text-[22px] leading-snug font-semibold tracking-[-0.01em]">{r.lead}</p>
                      <dl className="divide-line border-line mt-6 divide-y border-y">
                        {r.points.map(([title, text]) => (
                          <div key={title} className="py-3.5">
                            <dt className="font-medium">{title}</dt>
                            <dd className="text-muted mt-0.5 leading-relaxed">{text}</dd>
                          </div>
                        ))}
                      </dl>
                      <a href={wikiUrl(`/${r.help[0]}`)} className={`${LINK} mt-6 inline-block font-medium`}>
                        {r.help[1]}
                      </a>
                    </div>
                    <div className="relative">
                      <Screenshot src={r.shot.src} alt={r.shot.alt} url={`musikverein-gruenbach.${domain}${r.shot.path}`} />
                      {"overlay" in r && (
                        <figure
                          className={cn("border-line absolute -right-3 -bottom-8 hidden w-[34%] overflow-hidden rounded-md border bg-white sm:block", LIFT)}
                        >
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

        {/* The everyday chores, each with a small piece of the interface */}
        <section id="neu" className="bg-surface border-line scroll-mt-16 border-y">
          <div className={`${SECTION} py-16 lg:py-24`}>
            <h2 className={H2}>Weniger Zettel, weniger Nachtelefonieren.</h2>
            <p className={LEAD}>Was im Vereinsalltag am meisten Zeit kostet, erledigt sich hier fast von selbst.</p>
            <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              <Tile
                title="Beiträge einziehen statt nachlaufen"
                text="Mitglieder erteilen das SEPA-Mandat online. Ihr erstellt die Lastschrift-Datei für eure Bank mit einem Klick."
              >
                <div className={card}>
                  {(
                    [
                      ["Anna Gruber", "€ 40,00"],
                      ["Thomas Berger", "€ 40,00"],
                      ["Sophie Bauer", "€ 25,00"],
                    ] as const
                  ).map(([name, amount]) => (
                    <div key={name} className="border-line flex items-center justify-between gap-3 border-b py-2 first:pt-0">
                      <span className="font-medium">{name}</span>
                      <span>{amount}</span>
                    </div>
                  ))}
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-muted">3 Einzüge</span>
                    <span className={miniButton}>Datei für die Bank</span>
                  </div>
                </div>
              </Tile>
              <Tile
                title="Kontoauszug einlesen"
                text="Datei aus dem Online-Banking hochladen. Zahlungen werden den Beiträgen und Rechnungen zugeordnet, Einzüge nicht doppelt gebucht."
              >
                <div className={`${card} space-y-2.5`}>
                  {(
                    [
                      ["Beitrag Lukas Moser", "+ € 25,00"],
                      ["RE-2026-0002 Gemeinde", "+ € 481,00"],
                    ] as const
                  ).map(([what, amount]) => (
                    <div key={what} className="flex items-center gap-2">
                      <Check className="text-ok size-4 shrink-0" strokeWidth={3} />
                      <span className="truncate">{what}</span>
                      <span className="text-ok ml-auto font-medium whitespace-nowrap">{amount}</span>
                    </div>
                  ))}
                  <div className="text-muted flex items-center gap-2">
                    <span className="w-4 shrink-0 text-center">–</span>
                    <span className="truncate">Einzug Lastschrift</span>
                    <span className={`${badge} bg-line/60 text-ink ml-auto whitespace-nowrap`}>schon gebucht</span>
                  </div>
                </div>
              </Tile>
              <Tile
                title="Rundschreiben mit Versandprotokoll"
                text="Ihr seht für jede Person, ob die E-Mail hinausgegangen ist, und sendet nur an die erneut, bei denen es nicht geklappt hat."
              >
                <div className={card}>
                  {(
                    [
                      ["Anna Gruber", "Gesendet", "bg-ok-soft text-ok"],
                      ["Kurt Wimmer", "Fehlgeschlagen", "bg-danger-soft text-danger"],
                      ["Lena Hofer", "Gesendet", "bg-ok-soft text-ok"],
                    ] as const
                  ).map(([name, state, tone]) => (
                    <div key={name} className="border-line flex items-center justify-between gap-3 border-b py-2 first:pt-0">
                      <span className="font-medium">{name}</span>
                      <span className={`${badge} ${tone}`}>{state}</span>
                    </div>
                  ))}
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <span className="text-muted">2 von 3 gesendet</span>
                    <span className={miniButton}>Erneut senden</span>
                  </div>
                </div>
              </Tile>
              <Tile title="Dienstpläne fürs Fest" text="Ausschank, Kassa, Abbau: Mitglieder tragen sich selbst ein und werden am Vortag erinnert.">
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
                        <span className="text-muted tabular">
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
              <Tile title="Zu- und Absagen" text="Mitglieder antworten am Handy. Ihr seht, wer kommt, und erfasst danach die Anwesenheit.">
                <div className={card}>
                  <p className="font-medium">Gesamtprobe, Fr. 20:00</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className={`${badge} bg-ok-soft text-ok`}>Ich komme · 18</span>
                    <span className={`${badge} bg-line/60 text-ink`}>Vielleicht · 3</span>
                    <span className={`${badge} bg-danger-soft text-danger`}>Absage · 2</span>
                  </div>
                </div>
              </Tile>
              <Tile title="Online-Beitritt" text="Ein Formular für eure Website. Neue Mitglieder nehmt ihr mit einem Klick auf.">
                <div className={card}>
                  <p className="font-medium">Paul Neumann</p>
                  <p className="text-muted mt-0.5">„Ich spiele seit drei Jahren Posaune.“</p>
                  <span className={`${miniButton} mt-3 inline-block`}>Als Mitglied aufnehmen</span>
                </div>
              </Tile>
            </div>
          </div>
        </section>

        {/* Members: the app. A block in the main colour, like the cash balance on the app's overview. */}
        <section className={`${SECTION} py-16 lg:py-24`}>
          <div className="bg-loden dark:text-paper overflow-hidden rounded-lg px-6 py-12 text-white sm:px-12 lg:px-16 lg:py-16">
            <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
              <div className="relative mx-auto w-full max-w-[270px]">
                <figure className="overflow-hidden rounded-[2.2rem] border-[9px] border-[#18211c] bg-white shadow-[0_36px_70px_-34px_rgb(0_0_0/0.75)]">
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
                  className="border-line bg-surface text-ink absolute top-14 -right-3 flex w-[236px] gap-3 rounded-md border p-3 text-sm shadow-[0_18px_40px_-18px_rgb(0_0_0/0.6)] sm:-right-24"
                  aria-hidden
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#7a1f2b] text-[11px] font-bold text-white">MG</span>
                  <span>
                    <span className="block font-semibold">Neuer Termin: Gesamtprobe</span>
                    <span className="text-muted block">Fr., 20:00, Probelokal. Bitte zu- oder absagen.</span>
                  </span>
                </div>
              </div>
              <div>
                <h2 className={H2}>Der Verein in der Hosentasche.</h2>
                <p className="mt-3 max-w-xl text-lg leading-relaxed opacity-85">
                  Mitglieder holen sich den eigenen Bereich als App aufs Handy. Einen App Store braucht es dafür nicht: Seite öffnen, zum Startbildschirm
                  hinzufügen, fertig.
                </p>
                <ul className="mt-7 divide-y divide-white/20 border-y border-white/20 dark:divide-black/15 dark:border-black/15">
                  {[
                    "Zu Terminen zu- oder absagen",
                    "Für Helferdienste beim Fest eintragen",
                    "Beitragsstand sehen und das Lastschrift-Mandat erteilen",
                    "Benachrichtigung bei neuen Terminen und Rundschreiben",
                    "Termine über den eigenen Kalender-Link im Handy-Kalender",
                    "Freigegebene Dokumente und ausgeliehenes Inventar",
                  ].map((t) => (
                    <li key={t} className="flex items-start gap-3 py-2.5">
                      <Check className="mt-1 size-4 shrink-0 opacity-80" strokeWidth={3} aria-hidden />
                      {t}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Everything, as an index – set like the index of the guide it links to */}
        <section className={`${SECTION} pb-16 lg:pb-24`}>
          <h2 className={H2}>Alles dabei, nichts zum Dazukaufen.</h2>
          <p className={LEAD}>Jeder Punkt führt zur bebilderten Anleitung.</p>
          <div className="mt-10 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {INDEX.map((group) => (
              <div key={group.title}>
                <h3 className="border-loden border-b-2 pb-2 text-lg font-semibold">{group.title}</h3>
                <ul className="divide-line divide-y">
                  {group.items.map(([label, slug]) => (
                    <li key={label} className="py-2.5">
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
        <section id="sicherheit" className={`${SECTION} scroll-mt-16 pb-16 lg:pb-24`}>
          <div className="bg-rail text-rail-ink relative overflow-hidden rounded-lg px-6 py-12 sm:px-12 lg:px-16 lg:py-16">
            <Rings className="text-rail-ink/[0.06] absolute -top-40 -right-32 size-[520px]" />
            <h2 className={`${H2} relative max-w-3xl text-white`}>Mitgliederdaten gehören nicht in eine Excel-Datei im E-Mail-Postfach.</h2>
            <div className="relative mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {SECURITY.map((s) => (
                <div key={s.title} className="border-t border-white/15 pt-5">
                  <h3 className="flex items-center gap-2.5 font-semibold text-white">
                    <s.icon className="size-5 shrink-0 text-[#dcb35a]" aria-hidden />
                    {s.title}
                  </h3>
                  <p className="text-rail-ink/75 mt-2 leading-relaxed">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Getting started: a real sequence */}
        <section className={`${SECTION} pb-16 lg:pb-24`}>
          <h2 className={H2}>In drei Schritten startklar.</h2>
          <ol className="mt-10 grid gap-x-10 gap-y-8 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="border-loden border-t-2 pt-5">
                <span className="text-loden tabular text-sm font-semibold">Schritt {i + 1}</span>
                <h3 className="mt-1 text-xl font-semibold tracking-[-0.01em]">{step.title}</h3>
                <p className="text-muted mt-2 leading-relaxed">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* Pricing */}
        <section id="preise" className="bg-surface border-line scroll-mt-16 border-y">
          <div className={`${SECTION} py-16 lg:py-24`}>
            <h2 className={H2}>Ein Preis pro Verein.</h2>
            <p className={LEAD}>Im Jahr, unabhängig davon, wie viele aus dem Vorstand mitarbeiten. Alle Preise inklusive Umsatzsteuer.</p>
            {plans.length === 0 ? (
              <p className="mt-8 text-lg">Die Preise richten sich nach der Größe eures Vereins. Fragt uns einfach an.</p>
            ) : (
              <div className="mt-10 grid items-stretch gap-5 md:grid-cols-2 lg:grid-cols-3">
                {plans.map((p) => {
                  const hi = p.highlighted;
                  return (
                    <div key={p.id} className={cn("bg-paper flex flex-col rounded-lg border", hi ? "border-loden ring-loden ring-1" : "border-line")}>
                      <header
                        className={cn(
                          "flex items-center justify-between gap-3 border-b px-6 py-3.5",
                          hi ? "border-loden/30 bg-loden-soft rounded-t-lg" : "border-line",
                        )}
                      >
                        <p className="text-lg font-semibold">{p.name}</p>
                        {hi && <span className={`${badge} bg-loden dark:text-paper text-white`}>Empfohlen</span>}
                      </header>
                      <div className="flex flex-1 flex-col p-6">
                        {p.description && <p className="text-muted text-sm">{p.description}</p>}
                        <p className="mt-4">
                          {p.priceCents == null ? (
                            <span className="text-[32px] leading-none font-semibold tracking-[-0.02em]">auf Anfrage</span>
                          ) : (
                            <>
                              <span className="tabular text-[44px] leading-none font-semibold tracking-[-0.02em]">
                                {formatEur(p.priceCents / 100).replace(",00", "")}
                              </span>
                              <span className="text-muted"> / Jahr</span>
                            </>
                          )}
                        </p>
                        <ul className="divide-line border-line mt-6 flex-1 divide-y border-t text-[15px]">
                          {[
                            p.maxMembers ? `bis ${p.maxMembers} Mitglieder` : "unbegrenzt viele Mitglieder",
                            p.maxUsers ? `${p.maxUsers} Vorstandszugänge` : "unbegrenzt viele Vorstandszugänge",
                            p.modules.map((m) => MODULE_LABELS[m]).join(", "),
                            "Eigene Adresse und Erscheinungsbild",
                          ].map((line) => (
                            <li key={line} className="flex gap-3 py-2.5">
                              <Check className="text-loden mt-1 size-4 shrink-0" strokeWidth={3} aria-hidden /> {line}
                            </li>
                          ))}
                        </ul>
                        <a href={`/?paket=${p.id}#anfrage`} className={cn(buttonClass(hi ? "primary" : "secondary"), "mt-6 h-11")}>
                          {p.name} anfragen
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* FAQ */}
        <section id="fragen" className={`${SECTION} scroll-mt-16 py-16 lg:py-24`}>
          <div className="grid gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
            <div>
              <h2 className={H2}>Häufige Fragen</h2>
              <div className="border-line bg-surface divide-line mt-8 divide-y rounded-lg border">
                {FAQ.map(([q, a]) => (
                  <details key={q} className="group px-5 py-4">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium [&::-webkit-details-marker]:hidden">
                      {q}
                      <ChevronDown className="text-muted size-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
                    </summary>
                    <p className="text-muted mt-3 max-w-2xl leading-relaxed">{a}</p>
                  </details>
                ))}
              </div>
            </div>
            <aside className="border-line bg-surface h-fit rounded-lg border lg:mt-[4.4rem]">
              <header className="border-line flex items-center gap-2.5 border-b px-5 py-3">
                <BookOpen className="text-loden size-5" aria-hidden />
                <h2 className="font-semibold">Anleitungen für jede Aufgabe</h2>
              </header>
              <div className="p-5">
                <p className="text-muted leading-relaxed">Schritt für Schritt und mit Bildern, für Vorstand und Mitglieder, öffentlich lesbar.</p>
                <ul className="divide-line border-line mt-4 divide-y border-y">
                  {(
                    [
                      ["erste-schritte", "Erste Schritte für den Vorstand"],
                      ["mitglieder-importieren", "Mitgliederliste aus Excel übernehmen"],
                      ["beitragsrechnungen", "Beiträge vorschreiben"],
                      ["mitgliederbereich", "Was Mitglieder sehen"],
                    ] as const
                  ).map(([slug, label]) => (
                    <li key={slug} className="py-2.5">
                      <a href={wikiUrl(`/${slug}`)} className={LINK}>
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
                <a href={wikiUrl("/")} className={cn(buttonClass("secondary"), "mt-5")}>
                  Zur Hilfe
                </a>
              </div>
            </aside>
          </div>
        </section>

        {/* Inquiry + login, as the closing band */}
        <section className="bg-surface border-line border-t">
          <div className={`${SECTION} grid grid-cols-1 gap-10 py-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:py-24`}>
            <div id="anfrage" className="scroll-mt-24">
              <h2 className={H2}>Zugang für euren Verein anfragen</h2>
              <p className={`${LEAD} mb-8 max-w-xl`}>
                Wir melden uns innerhalb weniger Tage, richten euren Bereich ein und helfen beim Import der Mitgliederliste.
              </p>
              <InquiryForm token={formToken()} plans={plans.map((p) => ({ id: p.id, name: p.name }))} planId={planId} />
            </div>
            <aside id="anmelden" className="border-line bg-paper h-fit scroll-mt-24 rounded-lg border">
              <header className="border-line border-b px-5 py-3">
                <h2 className="font-semibold">Schon dabei?</h2>
              </header>
              <div className="p-5">
                <p className="text-muted mb-5 text-sm">Gib die Adresse eures Vereins ein, wir bringen dich zur Anmeldung.</p>
                <ClubFinderForm notFound={notFound} />
                {settings.email && (
                  <p className="text-muted mt-6 text-sm">
                    Fragen? Schreib an{" "}
                    <a href={`mailto:${settings.email}`} className={LINK}>
                      {settings.email}
                    </a>
                    .
                  </p>
                )}
              </div>
            </aside>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
