# Vereinsplattform

Mandantenfähige Vereinsverwaltung: Mitglieder, Beiträge, Kassabuch, Termine, Dokumente und Rundschreiben – für beliebig viele Vereine auf einer Installation, verwaltet über einen Plattform-Admin mit Lizenzen.

**Stack:** Next.js 16 (App Router, Server Actions) · React 19 · TypeScript · Tailwind CSS 4 · Prisma 6 · PostgreSQL 17 · Caddy (HTTPS) · Docker Compose

## Funktionen

| Bereich | Was es kann |
|---|---|
| **Mitglieder** | Anlegen, bearbeiten, Status (aktiv, passiv, Ehrenmitglied, ausgetreten), Suche und Filter, CSV-Import (Strichpunkt oder Komma, deutsche Datums- und Betragsformate) und CSV-Export, Geburtstagsliste |
| **Beiträge** | Jahresbeitrag pro Mitglied oder über **Beitragskategorien** (Erwachsene, Jugend, Familie …; Betrag ändern = alle Mitglieder der Kategorie zahlen den neuen), „bezahlt“ bucht automatisch eine Einnahme, Zurücknehmen entfernt sie wieder; Buchungsdatum wählbar; Filter „Beitrag offen“; das Beitragsjahr wechselt nur, wenn der Verein es abschließt (Erinnerung ab 15. Jänner, abschaltbar mit `FEE_YEAR_REMINDERS=off`) |
| **Finanzen** | Kassabuch mit Einnahmen und Ausgaben, Kategorien, Jahresübertrag (Endbestand → Anfangsbestand des Folgejahres), CSV-Export, PDF-Berichte: Jahresabschluss, Buchungsjournal mit laufendem Stand, Summen nach Kategorie, Jahressalden |
| **Budget** | Plan je Kategorie und Jahr, laufender Vergleich mit dem Kassabuch (Abweichung, Verbrauch im Verhältnis zum Jahr), Übernahme aus Vorjahres-Budget oder -Ergebnis, PDF für die Generalversammlung |
| **Rechnungsprüfung** | Eigene Rolle für die Rechnungsprüfer (§ 21 VerG): Buchungen abhaken, Rückfragen an den Kassier, Prüfbericht als PDF mit Empfehlung zur Entlastung; das geprüfte Jahr ist danach für Änderungen gesperrt |
| **SEPA-Lastschrift** | Mandate (auf Papier erfasst oder online im Mitgliederbereich), Lastschriftlauf als pain.008.001.08-Datei für die Bank mit Erst-/Folgelastschrift, Vorab-Information per E-Mail, Verbuchen nach dem Einzug, Rücklastschrift |
| **Kontoauszug-Import** | camt.053 (XML) oder CSV aus George, ELBA & Co.; erkennt Zahlungen zu Rechnungen (Rechnungsnummer + Betrag) und Beiträgen (IBAN oder Name + Betrag), übernimmt sie per Klick, bereits importierte Zeilen werden übersprungen |
| **Termine** | Termine mit Ort und Kosten (Kosten werden als Ausgabe gebucht und synchron gehalten), Einladung per E-Mail an Mitgliedergruppen, **Zu- und Absagen** im Mitgliederbereich, Anwesenheit erfassen und Jahresstatistik, **iCal-Abo** mit Ein-Klick-Abo (webcal) für Google/Outlook/Apple |
| **Versammlungen** | Generalversammlung und Sitzungen: Tagesordnung, Einladung per E-Mail mit Fristprüfung laut Statuten, Protokoll (auch als PDF), Beschlüsse mit Stimmen, durchsuchbare Beschlusssammlung |
| **Zusatzfunktionen** | Vom Verein selbst einschaltbar: **Online-Beitritt** (öffentliches Formular mit optionalem SEPA-Mandat, Annahme mit einem Klick), **Gruppen** (Abteilungen, Register, Mannschaften mit Gruppenterminen und Rundschreiben je Gruppe), **Helfer- und Dienstpläne** (Schichten zum Selbsteintragen, Erinnerung am Vortag), **Jubiläen und Ehrungen** (runde Geburtstage, Mitgliedsjubiläen, verliehene Ehrungen) |
| **App und Push** | Installierbar als App (Web-App-Manifest und Symbol je Verein), Push-Benachrichtigungen bei neuen Terminen, Rundschreiben und vor Helferdiensten |
| **Inventar** | Instrumente, Trachten, Dressen, Schlüssel; Verleih mit Rückgabedatum und Verlauf, Anzeige beim Mitglied und im Mitgliederbereich, Hinweis beim Austritt |
| **Notizen** | Vorstandsnotizen, anheftbar |
| **Dokumente** | Upload bis 20 MB, optional für Mitglieder freigeben |
| **Nachrichten** | Rundschreiben an Gruppen oder nur an Mitglieder mit offenem Beitrag, Vorlagen mit Platzhaltern (`{{vorname}}`, `{{beitrag}}`, `{{iban}}` …), Versandprotokoll; jede Person erhält eine eigene E-Mail |
| **Mitgliederbereich** | Mitglieder fordern selbst einen Zugang an (Link an die beim Verein hinterlegte Adresse) oder werden eingeladen; sehen Beitragsstatus mit Bankdaten, Termine, freigegebene Dokumente und pflegen ihre Kontaktdaten |
| **Rechnungen** | Rechnungen an Dritte mit Empfänger-Adressbuch (oder an Mitglieder), fortlaufende Nummern `RE-2026-0001`, PDF mit SEPA-QR-Code, Versand per E-Mail, Zahlungserinnerung (auch **automatisch** nach einstellbarer Frist, abschaltbar mit `INVOICE_REMINDERS=off`), Storno per Stornorechnung, „bezahlt“ bucht eine Einnahme ins Kassabuch |
| **Plattform** | Vereine samt erstem Vereins-Admin anlegen (Einladungslink statt Passwort), Module je Verein ein-/ausschalten, Lizenzen (Status, Laufzeit, max. Mitglieder, max. Zugänge) erstellen und zuweisen, Aktivitätsprotokoll, Verein löschen |

### Rollen im Verein

| Rolle | Darf |
|---|---|
| Vereins-Admin | alles, inkl. Vereinsdaten, Logo, Zugänge |
| Kassier | Finanzen, Beiträge, Beitragskategorien, Lastschriften und Kontoauszüge bearbeiten, alles andere ansehen |
| Schriftführer | Mitglieder, Inventar, Termine und Anwesenheit, Notizen, Versammlungen, Dokumente, Nachrichten bearbeiten; Finanzen ansehen |
| Vorstand | alles ansehen, nichts ändern |
| Rechnungsprüfer | Finanzen, Rechnungen, Mitglieder, Protokolle und Dokumente ansehen; Rechnungsprüfung durchführen (nur diese Rolle, nicht einmal der Vereins-Admin) |
| Mitglied | nur der eigene Mitgliederbereich |

Ohne gültige Lizenz ist ein Verein schreibgeschützt; Limits der Lizenz werden beim Anlegen und Importieren geprüft.

## Startseite und Rechtliches

Auf der Hauptdomain (`<BASE_DOMAIN>`) läuft die Startseite mit:

- Funktionen und echten Screenshots aus der App
- Preisliste: Pakete mit Haken „In der Preisliste anzeigen“, Preis pro Jahr und optionaler Empfehlung
- Anfrageformular und Vereinssuche

Das Formular arbeitet ohne Cookies und ohne fremde Captchas: verstecktes Feld, signierter Zeitstempel und Rate-Limit. Anfragen landen per Mail und unter *Plattform → Anfragen*; mit „Verein anlegen“ wird das Anlegeformular vorausgefüllt.

Rechtliche Seiten: `/impressum`, `/datenschutz`, `/nutzungsbedingungen`, `/auftragsverarbeitung` (AVV nach Art. 28 DSGVO).

- Die Betreiberangaben werden unter *Plattform → Rechtliches* gepflegt; bis die Pflichtangaben ausgefüllt sind, zeigen die Seiten markierte Platzhalter.
- Die Texte sind Vorlagen nach österreichischem Recht und **ersetzen keine Rechtsberatung**. Vor dem Livegang prüfen lassen.
- Was die Texte zusagen, muss der Betrieb auch einhalten, vor allem regelmäßige Backups und die Löschung 30 Tage nach Vertragsende.
- Die Screenshots der Startseite erzeugt `npx tsx scripts/landing-screenshots.ts` aus den Demo-Daten neu.

## Hilfe (Anwender-Wiki)

Unter `wiki.<BASE_DOMAIN>` läuft eine öffentliche Hilfe mit Anleitungen für Vorstand und Mitglieder: Themenübersicht, Suche, Inhaltsverzeichnis je Artikel und Bilder aus der Anwendung.

- **Verlinkt** von der Startseite (Kopfzeile, Vereinsjahr, Fragen, Fußzeile), von der Anmeldeseite und in der Vereinsverwaltung: „Hilfe zu dieser Seite“ in der Seitenleiste öffnet den Artikel zur aktuellen Seite.
- **Inhalte** sind Markdown-Dateien in `content/wiki/<artikel>.md` (Kopf mit `title` und `description`). Reihenfolge und Abschnitte stehen in `src/lib/wiki-nav.ts`, dort auch, welche App-Seite zu welchem Artikel führt. Ein Test prüft, dass jeder Artikel existiert und alle Links und Bilder auflösen.
- **Bilder** liegen in `public/hilfe-bilder/`. `npx tsx scripts/wiki-screenshots.ts` erzeugt sie aus den Demo-Daten neu (App mit `BASE_DOMAIN=localhost:3000`, vorher `npm run db:seed`).
- **Betrieb:** nichts zu tun – der DNS-Wildcard-Eintrag deckt `wiki.` ab, Caddy holt das Zertifikat automatisch. `wiki` ist als Vereinsadresse reserviert.

## Mandanten und White Label

Jeder Verein hat eine eigene Subdomain und ein eigenes Erscheinungsbild:

| Adresse | Inhalt |
|---|---|
| `<BASE_DOMAIN>` | Startseite: Verein über seine Adresse finden (keine öffentliche Vereinsliste) |
| `admin.<BASE_DOMAIN>` | Super-Admin-Panel: Vereine, Lizenzen, Pakete |
| `wiki.<BASE_DOMAIN>` | Hilfe mit Anleitungen für Vorstand und Mitglieder |
| `<verein>.<BASE_DOMAIN>` | Anmeldung, Vereinsverwaltung und Mitgliederbereich des Vereins |

- **Getrennte Sitzungen:** Ein Login gilt nur auf der eigenen Subdomain. Zugangsdaten eines Vereins funktionieren bei keinem anderen Verein, und das Super-Admin-Panel gibt es nur auf `admin.`.
- **Erscheinungsbild** (*Einstellungen → Erscheinungsbild*, Vereins-Admin):
  - Haupt- und Akzentfarbe mit Live-Vorschau. Zu helle Farben werden automatisch auf lesbaren Kontrast (WCAG AA) abgedunkelt, der Dunkelmodus wird abgeleitet.
  - Schrift aus fünf geprüften Schriften.
  - Logo hell und dunkel, Browser-Symbol.
  - Anmeldeseite mit Überschrift, Text und Hintergrundbild.
  - E-Mails mit Absendername, Logo, Farbe und Fußzeile; PDF-Berichte mit Briefkopf.
  - Ein dezentes „powered by Vereinsplattform“ bleibt sichtbar.
- **Subdomain ändern** kann nur der Super-Admin. Die alte Adresse leitet 90 Tage weiter.

### Zwei-Faktor-Anmeldung

- **Verfahren:** Authenticator-App (TOTP) und Passkeys, dazu 10 Wiederherstellungscodes, die nur einmal angezeigt werden. Jede Person verwaltet das unter **Sicherheit** (Link in der Seitenleiste).
- **Pflicht:** Für Super-Admins immer. Jeder Verein wählt unter *Einstellungen → Vorstand und Zugänge*, ob niemand, der Vorstand oder alle MFA verwenden müssen. Wer betroffen ist und noch keinen zweiten Faktor hat, kann bis zur Einrichtung nur die Seite „Sicherheit“ nutzen.
- **Zurücksetzen bei verlorenem Handy:** Der Vereins-Admin (für seinen Verein) oder der Super-Admin setzt MFA zurück. Die Person wird abgemeldet und per E-Mail informiert, der Vorgang landet im Protokoll.
- **Missbrauchsschutz:** Ein Passwort-Reset umgeht MFA nicht. Nach 5 Fehlversuchen pro Anmeldung bzw. 10 pro Zugang in 15 Minuten wird gesperrt.

Das letzte Sicherheits-Audit liegt unter [docs/security-audit.md](docs/security-audit.md).

### Super-Admin-Panel

- **Pakete** (z. B. Basis/Plus/Premium): Limits für Mitglieder und Zugänge, Laufzeit, enthaltene Module.
- **Lizenzen:** aus Paket erzeugen oder individuell anlegen, mit einem Klick verlängern (ab dem bisherigen Ende, bei abgelaufenen ab heute). Ein Verlauf protokolliert jede Änderung.
- **Ablauf-Erinnerungen:** 30, 7 und 1 Tag vor Ablauf an die Vereins-Admins und die Super-Admins. Ein Job im App-Container läuft alle 6 h und verschickt jede Erinnerung nur einmal. Abschalten mit `LICENSE_REMINDERS=off`.
- **Einmal-Passwort statt Einladung:** Beim Anlegen eines Vereins wählst du, ob der erste Admin einen Einladungslink per E-Mail bekommt oder ein **Einmal-Passwort**, das in der Konsole beim Verein unter *Vorstands-Zugänge* steht (zum persönlichen Weitergeben, kein Mailversand nötig). Es gilt 7 Tage und ist nur bis zur ersten Anmeldung sichtbar; danach muss die Person ein eigenes Passwort festlegen, vorher ist nichts anderes erreichbar. Über „Einmal-Passwort erstellen“ geht das auch später für jeden Vorstands-Zugang, etwa bei vergessenem Passwort; das alte Passwort gilt dann nicht mehr. Das Passwort liegt bis zur ersten Anmeldung verschlüsselt (AES-256-GCM mit `APP_SECRET`) in der Datenbank.
- **Als Verein einloggen:** Einmal-Link auf die Vereins-Subdomain, Sitzung 1 h. Ein rotes Banner zeigt den Modus an, Beginn und alle Aktionen stehen im Aktivitätsprotokoll des Vereins. „Zurück zur Plattform“ beendet die Sitzung.

### Rechnungen

Vereine (Admin und Kassier, Modul Finanzen) und der Super-Admin stellen Rechnungen aus.

- **Ablauf:** Entwurf → Ausstellen (vergibt die Nummer, friert Aussteller- und Empfängerdaten ein) → Senden → Bezahlt. Ausgestellte Rechnungen werden nicht gelöscht, sondern per Stornorechnung storniert; nur Entwürfe lassen sich löschen.
- **Nummern:** Präfix-Jahr-Laufnummer, je Aussteller und Jahr lückenlos. Das Präfix ist einstellbar.
- **Umsatzsteuer:** je Aussteller unter *Rechnungen → Einstellungen*: Kleinunternehmer (§ 6 Abs. 1 Z 27 UStG), steuerpflichtig mit Steuersätzen je Position und UID oder nicht steuerbar (typisch für Vereine). Welche Variante zutrifft, mit der Steuerberatung klären.
- **Zahlung:** IBAN/BIC und Verwendungszweck stehen auf der Rechnung, dazu ein SEPA-QR-Code (EPC) für Banking-Apps. Bezahlte Vereinsrechnungen landen als Einnahme „Rechnungen“ im Kassabuch.
- **Beitragsrechnungen (Soll-Rechnungen):** *Rechnungen → Beitragsrechnungen* schreibt den Jahresbeitrag vor, für alle offenen Mitglieder auf einmal oder einzeln, wahlweise als Entwurf, ausgestellt oder gleich per E-Mail. Wird die Rechnung bezahlt, gilt der Beitrag als bezahlt und wird nur einmal gebucht; „Als bezahlt buchen“ beim Mitglied schließt die offene Rechnung mit.
- **Abrechnung (Super-Admin):** Der Menüpunkt *Abrechnung* zeigt alle Lizenzen, deren aktuelle Laufzeit noch nicht verrechnet ist (unbefristete Lizenzen: das laufende Kalenderjahr), und erzeugt die Rechnungen per Knopf, einzeln oder gesammelt. Test-, gesperrte und abgelaufene Lizenzen werden nicht verrechnet.
- **Abo-Rechnungen der Plattform:** Beim Erzeugen oder Verlängern einer Lizenz aus einem Paket entsteht automatisch ein Rechnungsentwurf an den Verein. Der Super-Admin prüft und stellt aus. Vor der ersten Rechnung unter *Plattform → Rechnungen → Einstellungen* Bankverbindung und Steuerstatus eintragen; die Anschrift kommt aus *Rechtliches*. Vereine sehen ihre Rechnungen unter *Einstellungen → Rechnungen der Plattform*.

## Betrieb mit Docker

```bash
cp .env.example .env      # mindestens BASE_DOMAIN, POSTGRES_PASSWORD, DEFAULT_ADMIN_*, SMTP_* setzen
docker compose up -d --build
```

**DNS:** zwei Einträge auf den Server, `<BASE_DOMAIN>` und `*.<BASE_DOMAIN>` (Wildcard). Zugang zur DNS-API ist nicht nötig. Caddy holt beim ersten Aufruf je Subdomain ein Let's-Encrypt-Zertifikat (On-Demand-TLS) und fragt vorher die App (`/api/tls-check`). Zertifikate gibt es also nur für die Startseite, `admin.` und existierende Vereine.

- Migrationen laufen beim Start des App-Containers automatisch.
- Der Super-Admin aus `DEFAULT_ADMIN_EMAIL` / `DEFAULT_ADMIN_PASSWORD` (mind. 12 Zeichen) wird beim ersten Start angelegt. Er meldet sich auf `admin.<BASE_DOMAIN>` an und muss dort zuerst einen zweiten Faktor einrichten. Das Passwort aus `.env` gilt nur als Startwert. Zum Zurücksetzen einmalig `DEFAULT_ADMIN_RESET_PASSWORD=true` setzen und neu starten.
- `APP_SECRET` (mind. 32 Zeichen, z. B. `openssl rand -base64 48`) verschlüsselt die Zwei-Faktor-Schlüssel. Nach dem ersten Start nicht mehr ändern.
- **Automatischer Deploy:** Nach jedem grünen Merge auf `main` kann GitHub Actions die neue Version per SSH selbst ausrollen (`scripts/deploy.sh` mit eingeschränktem Deploy-Schlüssel). Einrichtung: [docs/deployment.md](docs/deployment.md).
- **Updates mit fertigem Image (empfohlen für kleine Server):** Nach jedem grünen CI-Lauf auf `main` baut GitHub Actions das Image und legt es als `ghcr.io/jessehaemmerle/vereinsplattform:latest` in die GitHub Container Registry. Der Server baut dann nichts mehr:
  ```bash
  # einmalig: Token unter GitHub → Settings → Developer settings → Personal access tokens (classic), nur Recht „read:packages“
  echo <TOKEN> | docker login ghcr.io -u <github-benutzer> --password-stdin
  # jedes Update
  git pull && docker compose pull app && docker compose up -d
  ```
  Ist das Paket auf GitHub öffentlich gestellt, entfällt der Login. Ein anderes Image (z. B. aus einem Fork) über `APP_IMAGE` in `.env`. Das Image ist für `linux/amd64` gebaut; ARM-Server bauen selbst.
- **Updates mit Build auf dem Server:** `git pull && docker compose up -d --build`. Abhängigkeiten werden nur neu installiert, wenn sich `package.json`/`package-lock.json` ändern; npm-Downloads und der Next.js-Build-Cache bleiben zwischen den Builds erhalten (BuildKit, Standard bei aktuellem Docker). Deshalb **nicht** mit `--no-cache` bauen und den Build-Cache nicht mit `docker builder prune` leeren. Die Typprüfung läuft in der CI statt im Docker-Build (einschalten: `--build-arg TYPECHECK=1`).
- **Arbeitsspeicher beim Bauen:** Der Build läuft mit einem Worker und braucht so etwa 1,2 GB; Datenbank, Caddy und die laufende App brauchen nebenher rund 0,7 GB. Auf einem Server mit 2 GB ist das knapp, deshalb eine Swap-Datei anlegen:
  ```bash
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
  ```
  Auf größeren Maschinen geht es mit mehr Workern schneller: `docker compose build --build-arg BUILD_WORKERS=3`.
- Der App-Container hat keinen eigenen offenen Port. Er ist nur über Caddy erreichbar, das den `Host`/`X-Forwarded-Host` setzt, aus dem die App den Verein bestimmt. Den Port 3000 deshalb nie direkt veröffentlichen.
- Daten liegen in den Volumes `db_data` (PostgreSQL) und `uploads` (Dokumente, Logos, Bilder). Der Dienst `backup` sichert beide jede Nacht, prüft die Wiederherstellung und meldet Probleme per E-Mail an die Plattform-Admins.
- E-Mails ohne echten Mailserver testen: `docker compose --profile mailtest up -d` mit `SMTP_HOST=mailpit` und `SMTP_PORT=1025`; das Postfach liegt unter http://localhost:8025.

**Datensicherung:** läuft automatisch, siehe [docs/datensicherung.md](docs/datensicherung.md). Wichtig ist eine Kopie an einem zweiten Ort (`BACKUP_RCLONE_REMOTE`), denn eine Sicherung auf demselben Server übersteht dessen Ausfall nicht. Sofort sichern: `docker compose exec backup sh /scripts/backup.sh now`.

**E-Mail ohne SMTP:** Sperrt der Hoster ausgehend die Mailports (25/465/587), geht der Versand auch über die HTTPS-Schnittstelle von [Lettermint](https://lettermint.co): `LETTERMINT_API_TOKEN` (Projekt-Token) und `MAIL_FROM` mit einer in Lettermint bestätigten Domain setzen, dann `docker compose up -d`. Prüfen unter *Plattform-Verwaltung → Rechtliches → Test-E-Mail*.

**Zustellberichte (Lettermint):** Kommt eine E-Mail eines Rundschreibens oder einer Einladung zurück (Adresse gibt es nicht, Postfach voll, Adresse gesperrt), steht das im Versandprotokoll des Vereins, und wer gesendet hat, bekommt je Versand eine E-Mail mit allen betroffenen Adressen. Dazu meldet Lettermint Rückläufer an die Plattform:

1. In Lettermint **Webhooks → Create webhook**, Adresse `https://<BASE_DOMAIN>/api/webhooks/lettermint`.
2. Unter **Settings → Events** einschalten: `message.hard_bounced`, `message.failed`, `message.suppressed`, `message.policy_rejected`.
3. Das **Signing secret** (`whsec_…`) als `LETTERMINT_WEBHOOK_SECRET` in die `.env`, dann `docker compose up -d`.
4. In Lettermint **Send test event**: Die Zustellung muss als erfolgreich erscheinen. Den Stand zeigt auch *Plattform-Verwaltung → Rechtliches → E-Mail-Versand*.

Die Plattform nimmt nur Meldungen mit gültiger Signatur an. Die Sammel-Mail geht etwa zehn Minuten nach der letzten Meldung zu einem Versand hinaus; später eintreffende Rückläufer kommen als Nachtrag. Sperrt Lettermint eine Adresse nach einem Rückläufer, hebst du die Sperre dort unter *Suppressions* auf. Über SMTP gibt es keine Zustellberichte: Rückläufer gehen dort als E-Mail an die Absenderadresse.

**Push-Benachrichtigungen** brauchen keine Einrichtung: Das Schlüsselpaar (VAPID) entsteht beim ersten Gebrauch und liegt verschlüsselt mit `APP_SECRET` in der Datenbank. Wer es selbst vorgeben will, setzt `VAPID_PUBLIC_KEY` und `VAPID_PRIVATE_KEY`. Hintergrundjobs lassen sich mit `INVOICE_REMINDERS=off`, `LICENSE_REMINDERS=off`, `SHIFT_REMINDERS=off`, `FEE_YEAR_REMINDERS=off`, `BIRTHDAY_MAILS=off` und `DELIVERY_REPORTS=off` abschalten.

### Erste Schritte

1. Auf `admin.<BASE_DOMAIN>` anmelden → **Pakete** anlegen.
2. **Vereine → Verein anlegen:** Name, Subdomain, Vereins-Admin und „Neue Lizenz aus Paket“. Der Vereins-Admin bekommt eine E-Mail mit der Vereinsadresse und einem Link zum Festlegen des Passworts.
3. Der Vereins-Admin gestaltet unter *Einstellungen → Erscheinungsbild* Farben und Logo, importiert die Mitglieder und verteilt den Link `<verein>.<BASE_DOMAIN>/registrieren` an die Mitglieder.

## Entwicklung

Voraussetzungen: Node.js 22, PostgreSQL 16+.

```bash
npm install
cp .env.example .env      # DATABASE_URL auf die lokale Datenbank setzen, SMTP_HOST leer lassen = Mails landen im Log
npm run db:migrate        # Schema anlegen
npm run db:seed           # Demo-Verein „Musikverein Grünbach“
npm run dev
```

Lokal ist `BASE_DOMAIN=localhost:3000`. Browser lösen `*.localhost` ohne DNS auf:

- http://admin.localhost:3000: Super-Admin (`DEFAULT_ADMIN_*` aus `.env`)
- http://musikverein-gruenbach.localhost:3000: `obfrau@demo.at` (Admin), `kassier@demo.at`, `mitglied@demo.at`
- http://sportunion-tal.localhost:3000: `obmann@demo.at` (zweiter Verein mit anderem Erscheinungsbild)

Passwort jeweils `demo-passwort-123`.

| Befehl | Zweck |
|---|---|
| `npm run lint` / `npm run typecheck` | ESLint, TypeScript |
| `npm test` | Unit-Tests (Vitest) |
| `npm run test:e2e` | End-to-End-Tests (Playwright) gegen eine laufende App mit Seed-Daten; `E2E_BASE_URL`, `E2E_BASE_DOMAIN` und `E2E_PROTOCOL` zum Umstellen |
| `npm run db:migrate` | neue Migration aus Schemaänderungen erzeugen |

### Aufbau

```
prisma/schema.prisma        Datenmodell
src/lib/                    Auth, Rechte, Lizenzen, Finanzlogik, PDF, iCal, CSV, Mail, Uploads
src/app/(auth)/             Anmelden, Passwort setzen/vergessen, Zugang anfordern
src/app/(app)/              Vereinsbereich, Mitgliederbereich, Plattform (/admin)
src/app/api/                Downloads: PDF/CSV, Dokumente, Logo, Kalender-Feed, Healthcheck
content/wiki/               Hilfe-Artikel (wiki.<BASE_DOMAIN>)
docker/                     Caddyfile, Entrypoint, Datensicherung (docker/backup)
docs/                       Betrieb: Deployment, Datensicherung, Sicherheitsprüfung
e2e/                        Playwright-Tests
```

## Lizenz

MIT
