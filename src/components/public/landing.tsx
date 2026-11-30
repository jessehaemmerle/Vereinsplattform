import { BookOpen, Check, KeyRound, Lock, Server, ShieldCheck } from "lucide-react";
import { db } from "@/lib/db";
import { baseDomain, wikiUrl } from "@/lib/hosts";
import { formatEur } from "@/lib/format";
import { formToken } from "@/lib/form-token";
import { getPlatformSettings } from "@/lib/legal";
import { MODULE_LABELS } from "@/lib/modules";
import { ClubFinderForm } from "@/app/club-finder";
import { InquiryForm } from "./inquiry-form";
import { ClubSwitcher } from "./club-switcher";
import { SiteFooter, SiteHeader } from "./site-chrome";

/** The club year: what the board does when, and which part of the platform helps. A real sequence, hence the months. */
const YEAR = [
  {
    when: "Jänner",
    title: "Beiträge vorschreiben",
    text: "Beitragsrechnungen für alle Mitglieder in einem Durchgang, mit QR-Code für die Banking-App. Wer zahlt, ist automatisch als bezahlt verbucht.",
    help: "beitragsrechnungen",
  },
  {
    when: "März",
    title: "Zur Generalversammlung einladen",
    text: "Termin anlegen, Einladung an alle Aktiven – jede Person bekommt eine eigene E-Mail, der Termin landet im Handy-Kalender.",
    help: "termine-und-kalender",
  },
  {
    when: "Juli",
    title: "Das Sommerfest abrechnen",
    text: "Rechnungen an Gemeinde und Sponsoren mit fortlaufender Nummer, Ausgaben und Einnahmen im Kassabuch nach Kategorien.",
    help: "rechnungen-schreiben",
  },
  {
    when: "Oktober",
    title: "Mitgliederstand pflegen",
    text: "Neue Mitglieder aus der Excel-Liste übernehmen, Austritte vermerken. Adressen halten die Mitglieder im eigenen Bereich selbst aktuell.",
    help: "mitglieder-importieren",
  },
  {
    when: "Dezember",
    title: "Kassaprüfung",
    text: "Jahresabschluss und Buchungsjournal mit laufendem Kassastand als PDF – mit eurem Logo im Briefkopf. Der Endbestand wird zum Anfangsbestand.",
    help: "berichte-und-jahresabschluss",
  },
];

const ALSO = [
  "Dokumente für Mitglieder freigeben",
  "Vorstandsnotizen",
  "Rollen für Kassier und Schriftführer",
  "CSV-Export",
  "Mitgliederbereich",
  "Hell- und Dunkelmodus",
];

const STEPS = [
  { title: "Anfragen", text: "Formular unten ausfüllen. Wir melden uns innerhalb weniger Tage." },
  { title: "Bereich bekommen", text: "Wir richten euren Verein unter eigener Adresse ein. Ihr bekommt einen Einladungslink oder ein Einmal-Passwort." },
  { title: "Loslegen", text: "Farben und Logo wählen, Mitgliederliste aus Excel importieren, Vorstand einladen – an einem Abend erledigt." },
];

const SECURITY = [
  { icon: Server, title: "Daten in der EU", text: "Betrieb auf Servern in der EU, Verschlüsselung bei jeder Verbindung." },
  { icon: Lock, title: "Jeder Verein für sich", text: "Eigene Adresse, getrennte Zugänge. Niemand sieht Daten eines anderen Vereins." },
  { icon: KeyRound, title: "Zwei-Faktor-Anmeldung", text: "Mit App oder Passkey – für den Vorstand auf Wunsch verpflichtend." },
  { icon: ShieldCheck, title: "DSGVO", text: "Auftragsverarbeitungsvertrag inklusive, Rollen für Kassier, Schriftführer und Vorstand." },
];

const FAQ: [string, string][] = [
  [
    "Brauchen wir dafür technisches Wissen?",
    "Nein. Wir richten euren Bereich ein, ihr bekommt einen Einladungslink oder ein Einmal-Passwort. Die Mitgliederliste importiert ihr aus Excel, und für jede Aufgabe gibt es eine bebilderte Anleitung in der Hilfe.",
  ],
  [
    "Können wir unsere bestehenden Daten übernehmen?",
    "Ja. Mitglieder kommen per CSV-Datei, die ihr aus Excel oder eurer bisherigen Software speichert. Anfangsbestand der Kassa tragt ihr einmal ein.",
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
    "Können Mitglieder selbst etwas sehen?",
    "Ja, wenn ihr wollt: Jedes Mitglied kann einen Zugang anfordern und sieht dann nur seine eigenen Daten, Termine und freigegebene Dokumente.",
  ],
];

function Screenshot({ src, alt, url, priority, className = "" }: { src: string; alt: string; url: string; priority?: boolean; className?: string }) {
  return (
    <figure className={`border-line overflow-hidden rounded-lg border bg-white shadow-[0_24px_60px_-28px_rgba(24,33,28,0.45)] ${className}`}>
      <div className="border-line flex items-center gap-2 border-b bg-[#f1f3f0] px-3 py-2">
        <span className="flex gap-1.5" aria-hidden>
          <i className="size-2.5 rounded-full bg-[#d9ddd8]" />
          <i className="size-2.5 rounded-full bg-[#d9ddd8]" />
          <i className="size-2.5 rounded-full bg-[#d9ddd8]" />
        </span>
        <span className="truncate rounded bg-white px-2 py-0.5 font-mono text-[11px] text-[#5d6a62]">{url}</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP, served as static file */}
      <img
        src={src}
        alt={alt}
        width={1600}
        height={1000}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        className="h-auto w-full"
      />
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
    <div className="bg-paper text-ink">
      <SiteHeader />
      <main>
        {/* Hero: the same platform in two clubs' colours */}
        <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-4 pt-14 pb-20 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:pt-20">
          <div>
            <h1 className="text-[40px] leading-[1.03] font-semibold tracking-[-0.03em] sm:text-[52px] lg:text-[48px] xl:text-[56px]">Die Vereinsverwaltung, die am Abend fertig wird.</h1>
            <p className="text-muted mt-6 max-w-xl text-lg leading-relaxed">
              Mitglieder, Beiträge, Kassabuch, Rechnungen und Termine an einem Ort – unter eurer eigenen Adresse und in den Farben eures Vereins. Für alle, die
              Vereinsarbeit ehrenamtlich neben dem Beruf machen.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a href="#anfrage" className="bg-loden hover:bg-loden-strong inline-flex h-11 items-center rounded-md px-5 font-medium text-white">
                Zugang für euren Verein anfragen
              </a>
              <a href="#vereinsjahr" className="border-line bg-surface hover:border-loden inline-flex h-11 items-center rounded-md border px-5 font-medium">
                Funktionen ansehen
              </a>
            </div>
            <ul className="text-muted mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <li className="flex items-center gap-2">
                <Server className="text-loden size-4" /> Server in der EU
              </li>
              <li className="flex items-center gap-2">
                <KeyRound className="text-loden size-4" /> Zwei-Faktor-Anmeldung
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="text-loden size-4" /> DSGVO-Auftragsverarbeitung
              </li>
            </ul>
          </div>
          <ClubSwitcher
            domain={domain}
            clubs={[
              {
                slug: "musikverein-gruenbach",
                name: "Musikverein",
                color: "#7a1f2b",
                src: "/landing/dashboard-musikverein.webp",
                alt: "Übersicht eines Musikvereins in Weinrot mit Kassastand, Mitgliedern und nächsten Terminen",
              },
              {
                slug: "sportunion-tal",
                name: "Sportunion",
                color: "#0b5cad",
                src: "/landing/dashboard-sportunion.webp",
                alt: "Dieselbe Übersicht bei einer Sportunion in Blau",
              },
            ]}
          />
        </section>

        {/* The club year */}
        <section id="vereinsjahr" className="border-line bg-surface scroll-mt-16 border-y">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-8">
            <h2 className="max-w-2xl text-[32px] leading-tight font-semibold tracking-[-0.015em]">Ein Vereinsjahr, an einem Ort.</h2>
            <p className="text-muted mt-3 max-w-2xl text-lg">Was der Vorstand übers Jahr erledigt – und wo die Plattform dabei Arbeit abnimmt.</p>
            <ol className="mt-12 grid gap-10 lg:grid-cols-5 lg:gap-6">
              {YEAR.map((y) => (
                <li key={y.when} className="border-loden relative border-l-2 pl-5 lg:border-t-2 lg:border-l-0 lg:pt-5 lg:pl-0">
                  <span className="bg-loden absolute top-0 -left-[7px] size-3 rounded-full lg:-top-[7px] lg:left-0" aria-hidden />
                  <p className="text-loden text-[15px] font-semibold">{y.when}</p>
                  <h3 className="mt-1 text-lg leading-snug font-semibold">{y.title}</h3>
                  <p className="text-muted mt-2 leading-relaxed">{y.text}</p>
                  <a href={wikiUrl(`/${y.help}`)} className="text-loden mt-3 inline-block text-sm underline-offset-4 hover:underline">
                    So geht’s
                  </a>
                </li>
              ))}
            </ol>
            <p className="text-muted mt-12 flex flex-wrap gap-x-2 gap-y-1">
              <span className="text-ink font-medium">Außerdem dabei:</span>
              {ALSO.map((a, i) => (
                <span key={a}>
                  {a}
                  {i < ALSO.length - 1 ? "," : "."}
                </span>
              ))}
            </p>
          </div>
        </section>

        {/* Invoices */}
        <section className="mx-auto max-w-6xl px-4 py-24 sm:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)]">
            <div>
              <h2 className="text-[32px] leading-tight font-semibold tracking-[-0.015em]">Rechnungen, die bezahlt werden.</h2>
              <p className="text-muted mt-4 leading-relaxed">
                Ständchen bei der Firmenfeier, Saalmiete, Sponsoring: Rechnungen mit allen Pflichtangaben, fortlaufender Nummer und eurem Logo. Der QR-Code
                füllt in der Banking-App Betrag und Verwendungszweck aus – und ist das Geld da, steht es mit einem Klick im Kassabuch.
              </p>
              <ul className="mt-6 space-y-2">
                {[
                  "Empfänger-Adressbuch für Gemeinde und Sponsoren",
                  "Mitgliedsbeiträge als Rechnung vorschreiben",
                  "Zahlungserinnerung und Storno per Knopfdruck",
                  "Nicht steuerbar, Kleinunternehmer oder mit Umsatzsteuer",
                ].map((t) => (
                  <li key={t} className="flex items-start gap-2">
                    <Check className="text-loden mt-1 size-4 shrink-0" /> {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative">
              <Screenshot
                src="/landing/beitragsrechnungen.webp"
                alt="Beitragsrechnungen: alle Mitglieder eines Jahres mit Beitrag und Rechnungsstatus"
                url={`musikverein-gruenbach.${domain}/rechnungen/beitraege`}
                className="w-[88%]"
              />
              <figure className="border-line absolute -right-2 -bottom-10 w-[46%] overflow-hidden rounded-md border bg-white shadow-[0_24px_60px_-24px_rgba(24,33,28,0.55)] sm:right-0">
                {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP, served as static file */}
                <img
                  src="/landing/rechnung.webp"
                  alt="Rechnung als PDF mit Zahlungsinformationen und QR-Code"
                  width={1600}
                  height={1347}
                  loading="lazy"
                  className="h-auto w-full"
                />
              </figure>
            </div>
          </div>
        </section>

        {/* Cash audit */}
        <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-8">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,6fr)_minmax(0,4fr)]">
            <Screenshot
              src="/landing/finanzen.webp"
              alt="Kassabuch mit Einnahmen, Ausgaben und PDF-Berichten"
              url={`musikverein-gruenbach.${domain}/finanzen`}
            />
            <div>
              <h2 className="text-[32px] leading-tight font-semibold tracking-[-0.015em]">Kassaprüfung ohne Schuhschachtel.</h2>
              <p className="text-muted mt-4 leading-relaxed">
                Jede Buchung mit Datum, Kategorie und Beleg-Beschreibung. Beiträge, Termin-Kosten und bezahlte Rechnungen buchen sich selbst. Jahresabschluss,
                Buchungsjournal und Summen je Kategorie sind jederzeit als PDF da.
              </p>
            </div>
          </div>
        </section>

        {/* Security */}
        <section id="sicherheit" className="bg-rail text-rail-ink scroll-mt-16">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-8">
            <h2 className="max-w-2xl text-[32px] leading-tight font-semibold tracking-[-0.015em]">
              Mitgliederdaten gehören nicht in eine Excel-Datei im E-Mail-Postfach.
            </h2>
            <div className="mt-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
              {SECURITY.map((s) => (
                <div key={s.title}>
                  <s.icon className="size-6 opacity-90" />
                  <h3 className="mt-4 font-semibold">{s.title}</h3>
                  <p className="text-rail-ink/75 mt-2 leading-relaxed">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Getting started: a real sequence */}
        <section className="mx-auto max-w-6xl px-4 pt-24 sm:px-8">
          <h2 className="text-[32px] leading-tight font-semibold tracking-[-0.015em]">So startet ihr</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="flex gap-4">
                <span className="border-loden text-loden flex size-10 shrink-0 items-center justify-center rounded-full border-2 font-semibold" aria-hidden>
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
        <section id="preise" className="mx-auto max-w-6xl scroll-mt-16 px-4 py-24 sm:px-8">
          <h2 className="text-[32px] leading-tight font-semibold tracking-[-0.015em]">Preise</h2>
          <p className="text-muted mt-3 max-w-2xl">
            Ein Jahrespreis pro Verein, unabhängig davon, wie viele aus dem Vorstand mitarbeiten. Alle Preise inklusive Umsatzsteuer.
          </p>
          {plans.length === 0 ? (
            <p className="mt-8 text-lg">Die Preise richten sich nach der Größe eures Vereins – fragt uns einfach an.</p>
          ) : (
            <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {plans.map((p) => (
                <div
                  key={p.id}
                  className={`bg-surface flex flex-col rounded-lg border p-6 ${p.highlighted ? "border-loden ring-loden/20 ring-4" : "border-line"}`}
                >
                  <p className="flex items-center justify-between gap-2 font-semibold">
                    {p.name}
                    {p.highlighted && <span className="bg-loden-soft text-loden rounded px-2 py-0.5 text-xs">Empfohlen</span>}
                  </p>
                  <p className="mt-4">
                    {p.priceCents == null ? (
                      <span className="text-2xl font-semibold">auf Anfrage</span>
                    ) : (
                      <>
                        <span className="text-[36px] font-semibold tracking-tight">{formatEur(p.priceCents / 100).replace(",00", "")}</span>
                        <span className="text-muted"> / Jahr</span>
                      </>
                    )}
                  </p>
                  {p.description && <p className="text-muted mt-2 text-sm">{p.description}</p>}
                  <ul className="mt-6 flex-1 space-y-2 text-[15px]">
                    <li className="flex gap-2">
                      <Check className="text-loden mt-0.5 size-4 shrink-0" /> {p.maxMembers ? `bis ${p.maxMembers} Mitglieder` : "unbegrenzt viele Mitglieder"}
                    </li>
                    <li className="flex gap-2">
                      <Check className="text-loden mt-0.5 size-4 shrink-0" />{" "}
                      {p.maxUsers ? `${p.maxUsers} Vorstandszugänge` : "unbegrenzt viele Vorstandszugänge"}
                    </li>
                    <li className="flex gap-2">
                      <Check className="text-loden mt-0.5 size-4 shrink-0" /> {p.modules.map((m) => MODULE_LABELS[m]).join(", ")}
                    </li>
                    <li className="flex gap-2">
                      <Check className="text-loden mt-0.5 size-4 shrink-0" /> Eigene Adresse und Erscheinungsbild
                    </li>
                  </ul>
                  <a
                    href={`/?paket=${p.id}#anfrage`}
                    className={`mt-6 inline-flex h-10 items-center justify-center rounded-md px-4 font-medium ${p.highlighted ? "bg-loden hover:bg-loden-strong text-white" : "border-line hover:border-loden border"}`}
                  >
                    {p.name} anfragen
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* FAQ */}
        <section id="fragen" className="border-line bg-surface scroll-mt-16 border-y">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
            <div>
              <h2 className="text-[32px] leading-tight font-semibold tracking-[-0.015em]">Häufige Fragen</h2>
              <div className="divide-line border-line mt-8 divide-y border-y">
                {FAQ.map(([q, a]) => (
                  <details key={q} className="group py-4">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                      {q}
                      <span className="text-loden text-xl transition-transform group-open:rotate-45" aria-hidden>
                        +
                      </span>
                    </summary>
                    <p className="text-muted mt-3 leading-relaxed">{a}</p>
                  </details>
                ))}
              </div>
            </div>
            <aside className="bg-rail text-rail-ink h-fit rounded-lg p-6">
              <BookOpen className="size-6 opacity-90" aria-hidden />
              <h2 className="mt-4 text-xl font-semibold">Anleitungen für jede Aufgabe</h2>
              <p className="text-rail-ink/75 mt-2 leading-relaxed">Schritt für Schritt und mit Bildern – für Vorstand und Mitglieder, öffentlich lesbar.</p>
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
                    <a href={wikiUrl(`/${slug}`)} className="underline-offset-4 hover:underline">
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
              <a href={wikiUrl("/")} className="bg-rail-ink text-rail mt-6 inline-flex h-10 items-center rounded-md px-4 font-medium">
                Zur Hilfe
              </a>
            </aside>
          </div>
        </section>

        {/* Inquiry + login */}
        <section className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-4 py-24 sm:px-8 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
          <div id="anfrage" className="scroll-mt-20">
            <h2 className="text-[32px] leading-tight font-semibold tracking-[-0.015em]">Zugang für euren Verein anfragen</h2>
            <p className="text-muted mt-3 mb-8 max-w-xl">
              Wir melden uns innerhalb weniger Tage, richten euren Bereich ein und helfen beim Import der Mitgliederliste.
            </p>
            <InquiryForm token={formToken()} plans={plans.map((p) => ({ id: p.id, name: p.name }))} planId={planId} />
          </div>
          <aside id="anmelden" className="border-line bg-surface h-fit scroll-mt-20 rounded-lg border p-6">
            <h2 className="text-lg font-semibold">Schon dabei?</h2>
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
