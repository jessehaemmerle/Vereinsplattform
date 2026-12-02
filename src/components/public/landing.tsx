import { Bell, BookOpen, Check, DatabaseBackup, KeyRound, Lock, ScrollText, Server, ShieldCheck, Smartphone } from "lucide-react";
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
const H2 = `${DISPLAY} text-[32px] leading-[1.12] font-bold tracking-[-0.01em] sm:text-[40px]`;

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

/** Flags of the garland: colours that hold up against the dark fir green. */
const FLAGS = ["#b8323f", "#e2b340", "#f1ede0", "#3b78d8", "#d5482f"];

/**
 * A string of pennants across the top of the hero, as at every club's summer fête. Drawn once for a
 * 1440 px wide stage and cropped at the sides on narrower screens, so the flags keep their size.
 */
function Garland() {
  const span = 240;
  const flags = Array.from({ length: 6 * 5 }, (_, i) => {
    const t = ((i % 5) + 0.5) / 5;
    const x = Math.floor(i / 5) * span + t * span;
    const y = 3 + 64 * t * (1 - t); // the string sags between its fixing points
    const tilt = (Math.atan((64 * (1 - 2 * t)) / span) * 180) / Math.PI;
    return { x, y, tilt, color: FLAGS[i % FLAGS.length] };
  });
  return (
    <svg viewBox="0 0 1440 62" preserveAspectRatio="xMidYMin slice" className="pointer-events-none absolute inset-x-0 top-0 h-[62px] w-full" aria-hidden>
      <path
        d={Array.from({ length: 6 }, (_, i) => `M${i * span},3 Q${i * span + span / 2},35 ${(i + 1) * span},3`).join(" ")}
        fill="none"
        stroke="#e2b340"
        strokeOpacity="0.55"
        strokeWidth="1.5"
      />
      {flags.map((f, i) => (
        <path key={i} d="M-14,0 L14,0 L0,32 Z" fill={f.color} transform={`translate(${f.x.toFixed(1)} ${f.y.toFixed(1)}) rotate(${f.tilt.toFixed(1)})`} />
      ))}
    </svg>
  );
}

function Screenshot({ src, alt, url, className = "" }: { src: string; alt: string; url: string; className?: string }) {
  return (
    <figure className={`border-line overflow-hidden rounded-xl border bg-white shadow-[0_30px_70px_-34px_rgba(24,33,28,0.5)] ${className}`}>
      <div className="border-line flex items-center gap-2 border-b bg-[#f1f3f0] px-3 py-2">
        <span className="flex gap-1.5" aria-hidden>
          <i className="size-2.5 rounded-full bg-[#d3d8d2]" />
          <i className="size-2.5 rounded-full bg-[#d3d8d2]" />
          <i className="size-2.5 rounded-full bg-[#d3d8d2]" />
        </span>
        <span className="truncate rounded bg-white px-2 py-0.5 text-[12px] text-[#5d6a62]">{url}</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP, served as static file */}
      <img src={src} alt={alt} width={1600} height={1000} loading="lazy" className="h-auto w-full" />
    </figure>
  );
}

export async function Landing({ notFound, planId }: { notFound?: boolean; planId?: string }) {
  const [plans, settings] = await Promise.all([
    db.licensePlan.findMany({ where: { publicListed: true, active: true }, orderBy: [{ sortOrder: "asc" }, { priceCents: "asc" }] }),
    getPlatformSettings(),
  ]);
  const domain = baseDomain().replace(/:\d+$/, "");

  return (
    <div className={`bg-paper text-ink ${displayFont.variable}`}>
      <SiteHeader dark />
      <main>
        {/* Hero: the visitor's own club in its own colours */}
        <section className="bg-rail text-rail-ink relative overflow-hidden">
          <Garland />
          <div className="mx-auto max-w-6xl px-4 pt-24 pb-14 sm:px-8 lg:pt-28 lg:pb-20">
            <h1
              className={`${DISPLAY} max-w-4xl text-[34px] leading-[1.06] font-bold tracking-[-0.02em] text-balance text-white sm:text-[56px] lg:text-[68px]`}
            >
              Die Vereinsverwaltung, die am Abend fertig wird.
            </h1>
            <div className="mt-10 grid grid-cols-1 items-start gap-12 lg:mt-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
              <div className="lg:pt-4">
                <p className="max-w-xl text-lg leading-relaxed sm:text-xl">
                  Mitglieder, Beiträge, Kassabuch, Rechnungen und Termine an einem Ort. Unter eurer eigenen Adresse, in den Farben eures Vereins und am Handy
                  als App.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <a href="#anfrage" className="text-rail inline-flex h-12 items-center rounded-md bg-white px-6 font-semibold hover:bg-white/90">
                    Zugang anfragen
                  </a>
                  <a
                    href="#funktionen"
                    className="inline-flex h-12 items-center rounded-md border border-white/30 px-6 font-medium text-white hover:border-white"
                  >
                    Funktionen ansehen
                  </a>
                </div>
                <p className="text-rail-ink/70 mt-6 text-sm">Für alle, die Vereinsarbeit ehrenamtlich neben dem Beruf machen.</p>
              </div>
              <ClubPreview domain={domain} />
            </div>
          </div>
          <ul className="text-rail-ink/85 mx-auto flex max-w-6xl flex-wrap gap-x-8 gap-y-3 border-t border-white/10 px-4 py-5 text-sm sm:px-8">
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
                <Icon className="size-4 text-[#e2b340]" aria-hidden /> {label}
              </li>
            ))}
          </ul>
        </section>

        {/* By function in the club */}
        <section id="funktionen" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-20 sm:px-8 lg:py-24">
          <h2 className={`${H2} max-w-2xl`}>Für jede Aufgabe im Vorstand.</h2>
          <p className="text-muted mt-3 mb-8 max-w-2xl text-lg">Wählt eure Funktion und seht, was euch die Plattform abnimmt.</p>
          <RoleTabs
            label="Funktion im Verein"
            tabs={ROLES.map((r) => ({
              key: r.key,
              label: r.label,
              panel: (
                <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
                  <div>
                    <p className={`${DISPLAY} text-2xl leading-snug font-semibold`}>{r.lead}</p>
                    <dl className="mt-6 space-y-4">
                      {r.points.map(([title, text]) => (
                        <div key={title} className="flex gap-3">
                          <Check className="text-loden mt-1 size-5 shrink-0" aria-hidden />
                          <div>
                            <dt className="font-semibold">{title}</dt>
                            <dd className="text-muted leading-relaxed">{text}</dd>
                          </div>
                        </div>
                      ))}
                    </dl>
                    <a href={wikiUrl(`/${r.help[0]}`)} className="text-loden mt-6 inline-block font-medium underline-offset-4 hover:underline">
                      {r.help[1]}
                    </a>
                  </div>
                  <div className="relative pb-10">
                    <Screenshot
                      src={r.shot.src}
                      alt={r.shot.alt}
                      url={`musikverein-gruenbach.${domain}${r.shot.path}`}
                      className={"overlay" in r ? "w-[90%]" : ""}
                    />
                    {"overlay" in r && (
                      <figure className="border-line absolute right-0 bottom-0 w-[42%] overflow-hidden rounded-lg border bg-white shadow-[0_24px_60px_-24px_rgba(24,33,28,0.6)]">
                        {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP, served as static file */}
                        <img src={r.overlay.src} alt={r.overlay.alt} width={1600} height={r.overlay.height} loading="lazy" className="h-auto w-full" />
                      </figure>
                    )}
                  </div>
                </div>
              ),
            }))}
          />
        </section>

        {/* Members: the app */}
        <section className="bg-loden-soft">
          <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-4 py-20 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:py-24">
            <div className="relative mx-auto w-full max-w-[300px]">
              <figure className="overflow-hidden rounded-[2.4rem] border-[10px] border-[#18211c] bg-white shadow-[0_40px_80px_-36px_rgba(24,33,28,0.7)]">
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
                className="bg-surface border-line absolute top-16 -right-4 flex w-[250px] gap-3 rounded-xl border p-3 text-sm shadow-[0_18px_40px_-18px_rgba(24,33,28,0.55)] sm:-right-24"
                aria-hidden
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#7a1f2b] text-white">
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
              <p className="text-muted mt-4 max-w-xl text-lg leading-relaxed">
                Mitglieder holen sich den eigenen Bereich als App aufs Handy. Einen App Store braucht es dafür nicht: Seite öffnen, zum Startbildschirm
                hinzufügen, fertig.
              </p>
              <ul className="mt-6 max-w-xl space-y-3">
                {[
                  "Zu Terminen zu- oder absagen",
                  "Für Helferdienste beim Fest eintragen",
                  "Beitragsstand sehen und das Lastschrift-Mandat erteilen",
                  "Benachrichtigung bei neuen Terminen und Rundschreiben",
                  "Freigegebene Dokumente und ausgeliehenes Inventar",
                ].map((t) => (
                  <li key={t} className="flex items-start gap-3">
                    <Check className="text-loden mt-1 size-5 shrink-0" aria-hidden /> {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* Everything, as an index */}
        <section className="mx-auto max-w-6xl px-4 py-20 sm:px-8 lg:py-24">
          <h2 className={H2}>Alles dabei, nichts zum Dazukaufen.</h2>
          <p className="text-muted mt-3 max-w-2xl text-lg">Jeder Punkt führt zur bebilderten Anleitung.</p>
          <div className="mt-10 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {INDEX.map((group) => (
              <div key={group.title}>
                <h3 className={`${DISPLAY} text-loden text-xl font-semibold`}>{group.title}</h3>
                <ul className="mt-3 space-y-1.5">
                  {group.items.map(([label, slug]) => (
                    <li key={label}>
                      {slug ? (
                        <a href={wikiUrl(`/${slug}`)} className="hover:text-loden underline-offset-4 hover:underline">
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
        <section id="sicherheit" className="bg-rail text-rail-ink scroll-mt-16">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-8 lg:py-24">
            <h2 className={`${H2} max-w-3xl text-white`}>Mitgliederdaten gehören nicht in eine Excel-Datei im E-Mail-Postfach.</h2>
            <div className="mt-12 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {SECURITY.map((s) => (
                <div key={s.title} className="flex gap-4">
                  <s.icon className="mt-0.5 size-6 shrink-0 text-[#e2b340]" aria-hidden />
                  <div>
                    <h3 className="font-semibold text-white">{s.title}</h3>
                    <p className="text-rail-ink/80 mt-1 leading-relaxed">{s.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Getting started: a real sequence */}
        <section className="mx-auto max-w-6xl px-4 pt-20 sm:px-8 lg:pt-24">
          <h2 className={H2}>So startet ihr.</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-4">
                <span className={`${DISPLAY} bg-loden flex size-11 shrink-0 items-center justify-center rounded-full text-lg font-bold text-white`} aria-hidden>
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-lg font-semibold">{step.title}</h3>
                  <p className="text-muted mt-1 leading-relaxed">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Pricing */}
        <section id="preise" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-20 sm:px-8 lg:py-24">
          <h2 className={H2}>Ein Preis pro Verein.</h2>
          <p className="text-muted mt-3 max-w-2xl text-lg">
            Im Jahr, unabhängig davon, wie viele aus dem Vorstand mitarbeiten. Alle Preise inklusive Umsatzsteuer.
          </p>
          {plans.length === 0 ? (
            <p className="mt-8 text-lg">Die Preise richten sich nach der Größe eures Vereins. Fragt uns einfach an.</p>
          ) : (
            <div className="mt-10 grid items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3">
              {plans.map((p) => {
                const hi = p.highlighted;
                return (
                  <div key={p.id} className={`flex flex-col rounded-xl p-7 ${hi ? "bg-rail text-rail-ink" : "bg-surface border-line border"}`}>
                    <p className={`${DISPLAY} flex items-center justify-between gap-2 text-xl font-semibold ${hi ? "text-white" : ""}`}>
                      {p.name}
                      {hi && <span className="rounded bg-[#e2b340] px-2 py-0.5 font-sans text-xs font-semibold text-[#1f3f2f]">Empfohlen</span>}
                    </p>
                    <p className={`mt-4 ${hi ? "text-white" : ""}`}>
                      {p.priceCents == null ? (
                        <span className={`${DISPLAY} text-3xl font-bold`}>auf Anfrage</span>
                      ) : (
                        <>
                          <span className={`${DISPLAY} text-[44px] leading-none font-bold tracking-tight`}>
                            {formatEur(p.priceCents / 100).replace(",00", "")}
                          </span>
                          <span className={hi ? "text-rail-ink/75" : "text-muted"}> / Jahr</span>
                        </>
                      )}
                    </p>
                    {p.description && <p className={`mt-2 text-sm ${hi ? "text-rail-ink/75" : "text-muted"}`}>{p.description}</p>}
                    <ul className="mt-6 flex-1 space-y-2 text-[15px]">
                      {[
                        p.maxMembers ? `bis ${p.maxMembers} Mitglieder` : "unbegrenzt viele Mitglieder",
                        p.maxUsers ? `${p.maxUsers} Vorstandszugänge` : "unbegrenzt viele Vorstandszugänge",
                        p.modules.map((m) => MODULE_LABELS[m]).join(", "),
                        "Eigene Adresse und Erscheinungsbild",
                      ].map((line) => (
                        <li key={line} className="flex gap-2">
                          <Check className={`mt-0.5 size-4 shrink-0 ${hi ? "text-[#e2b340]" : "text-loden"}`} aria-hidden /> {line}
                        </li>
                      ))}
                    </ul>
                    <a
                      href={`/?paket=${p.id}#anfrage`}
                      className={`mt-7 inline-flex h-11 items-center justify-center rounded-md px-4 font-medium ${
                        hi ? "text-rail bg-white hover:bg-white/90" : "border-line hover:border-loden border"
                      }`}
                    >
                      {p.name} anfragen
                    </a>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* FAQ */}
        <section id="fragen" className="border-line bg-surface scroll-mt-16 border-y">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:py-24">
            <div>
              <h2 className={H2}>Häufige Fragen</h2>
              <div className="divide-line border-line mt-8 divide-y border-y">
                {FAQ.map(([q, a]) => (
                  <details key={q} className="group py-4">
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
            <aside className="bg-loden-soft h-fit rounded-xl p-7">
              <BookOpen className="text-loden size-6" aria-hidden />
              <h2 className={`${DISPLAY} mt-4 text-xl font-semibold`}>Anleitungen für jede Aufgabe</h2>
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
              <a href={wikiUrl("/")} className="bg-loden hover:bg-loden-strong mt-6 inline-flex h-10 items-center rounded-md px-4 font-medium text-white">
                Zur Hilfe
              </a>
            </aside>
          </div>
        </section>

        {/* Inquiry + login */}
        <section className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-4 py-20 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)] lg:py-24">
          <div id="anfrage" className="scroll-mt-20">
            <h2 className={H2}>Zugang für euren Verein anfragen</h2>
            <p className="text-muted mt-3 mb-8 max-w-xl text-lg">
              Wir melden uns innerhalb weniger Tage, richten euren Bereich ein und helfen beim Import der Mitgliederliste.
            </p>
            <InquiryForm token={formToken()} plans={plans.map((p) => ({ id: p.id, name: p.name }))} planId={planId} />
          </div>
          <aside id="anmelden" className="border-line bg-surface h-fit scroll-mt-20 rounded-xl border p-7">
            <h2 className={`${DISPLAY} text-xl font-semibold`}>Schon dabei?</h2>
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
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
