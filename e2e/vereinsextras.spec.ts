import { test } from "@playwright/test";
import { testDb } from "./db";
import { ADMIN, CLUB, browserFetch, expect, login, useAdminSession } from "./helpers";

// Rechnungsprüfung, Online-Beitritt, Gruppen, Dienstpläne, Ehrungen, Budget, App/Push, Datensicherung.
// Requires the demo seed (all optional features switched on for the Musikverein).
const db = testDb();
const slug = "musikverein-gruenbach";
const year = new Date().getFullYear();
let clubId = "";
let leitnerJoined: Date | null = null;

async function cleanUp() {
  clubId = (await db.club.findUniqueOrThrow({ where: { slug } })).id;
  await db.club.update({ where: { id: clubId }, data: { features: ["BEITRITT", "GRUPPEN", "DIENSTPLAENE", "EHRUNGEN"] } });
  await db.audit.deleteMany({ where: { clubId, year } });
  await db.member.deleteMany({ where: { clubId, email: "erika.probe@example.org" } });
  await db.membershipApplication.deleteMany({ where: { clubId, email: "erika.probe@example.org" } });
  await db.event.deleteMany({ where: { clubId, title: "Testgruppen-Probe" } });
  await db.group.deleteMany({ where: { clubId, name: "Testgruppe" } });
  await db.shiftSignup.deleteMany({ where: { shift: { clubId, title: "Abbau" }, member: { lastName: "Wagner" } } });
  await db.shift.deleteMany({ where: { clubId, title: "Getränkelieferung" } });
  await db.honor.deleteMany({ where: { clubId, title: "15 Jahre Mitglied" } });
  await db.budgetLine.updateMany({ where: { clubId, year, category: "Material" }, data: { amount: 800 } });
}

test.beforeAll(async () => {
  await cleanUp();
  // a membership jubilee this year, whatever year the tests run in
  const leitner = await db.member.findFirstOrThrow({ where: { clubId, lastName: "Leitner" } });
  leitnerJoined = leitner.joinedAt;
  await db.member.update({ where: { id: leitner.id }, data: { joinedAt: new Date(Date.UTC(year - 15, 2, 1)) } });
});

test.afterAll(async () => {
  await cleanUp();
  await db.member.updateMany({ where: { clubId, lastName: "Leitner" }, data: { joinedAt: leitnerJoined } });
  await db.$disconnect();
});

test("Rechnungsprüfung: prüfen, Rückfrage, Antwort, Abschluss mit Prüfbericht und gesperrtem Jahr", async ({ browser }) => {
  const auditor = await browser.newPage();
  await login(auditor, CLUB, "pruefer@demo.at");
  await auditor.getByRole("link", { name: "Rechnungsprüfung", exact: true }).click();
  await auditor.getByRole("link", { name: `Rechnungsjahr ${year}` }).click();
  await expect(auditor.getByRole("heading", { name: `Rechnungsprüfung ${year}` })).toBeVisible();

  const row = (page: typeof auditor, text: string) => page.getByTestId("audit-row").filter({ hasText: text });
  await row(auditor, "Kulturförderung Land OÖ").getByRole("button", { name: "Geprüft" }).click();
  await expect(row(auditor, "Kulturförderung Land OÖ").getByText("geprüft", { exact: true })).toBeVisible();

  const asked = row(auditor, "Beitrag").first();
  await asked.getByText("Rückfrage stellen").click();
  await asked.getByLabel("Rückfrage an den Kassier").fill("Wo ist der Kontoauszug zu dieser Zahlung?");
  await asked.getByRole("button", { name: "Rückfrage speichern" }).click();
  await expect(asked.getByText("Noch nicht beantwortet.")).toBeVisible();

  // closing is refused while a question is open
  await auditor.getByRole("button", { name: "Prüfung abschließen" }).click();
  await expect(auditor.getByText("Es ist noch 1 Rückfrage unbeantwortet.")).toBeVisible();

  const treasurer = await browser.newPage();
  await login(treasurer, CLUB, "kassier@demo.at");
  await expect(treasurer.getByTestId("dashboard-todo")).toContainText("1 Rückfrage der Rechnungsprüfer offen");
  await treasurer.getByRole("link", { name: "1 Rückfrage der Rechnungsprüfer offen" }).click();
  await treasurer.getByText("Beantworten").click();
  await treasurer.getByLabel("Antwort").fill("Liegt im Ordner Kontoauszüge, Blatt 3.");
  await treasurer.getByRole("button", { name: "Antwort speichern" }).click();
  await expect(treasurer.getByText("Antwort gespeichert.")).toBeVisible();

  await auditor.reload();
  await expect(auditor.getByLabel("Rechnungsprüfer")).toHaveValue("Karl Wimmer");
  await auditor.getByRole("button", { name: "Prüfung abschließen" }).click();
  // the page turns into the finished report
  await expect(auditor.getByRole("link", { name: "Prüfbericht (PDF)" })).toBeVisible();
  await expect(auditor.getByText("Entlastung des Vorstands empfohlen")).toBeVisible();
  const pdf = await browserFetch(auditor, `/api/pruefung/${year}/bericht`);
  expect(pdf.status).toBe(200);
  expect(pdf.head).toBe("%PDF-");

  // the treasurer can no longer change bookings of the audited year
  await treasurer.goto(`${CLUB}/finanzen?jahr=${year}`);
  await treasurer.getByRole("link", { name: "Kulturförderung Land OÖ" }).click();
  await treasurer.getByLabel("Betrag (EUR)").fill("1600");
  await treasurer.getByRole("button", { name: /speichern/i }).click();
  await expect(treasurer.getByText(/von den Rechnungsprüfern abgeschlossen/)).toBeVisible();

  // auditors see the books but cannot change them
  await auditor.goto(`${CLUB}/finanzen`);
  await expect(auditor.getByRole("link", { name: "Buchung erfassen" })).toHaveCount(0);
  await auditor.close();
  await treasurer.close();
});

test("Online-Beitritt: Antrag stellen und als Mitglied aufnehmen", async ({ page }) => {
  await page.goto(`${CLUB}/login`);
  await page.getByRole("link", { name: "Mitglied werden" }).click();
  await expect(page.getByRole("heading", { name: "Mitglied werden" })).toBeVisible();
  await expect(page.getByText(/Proben sind jeden Freitag/)).toBeVisible();
  await page.getByLabel("Vorname").fill("Erika");
  await page.getByLabel("Nachname").fill("Probe");
  await page.getByLabel("E-Mail").fill("erika.probe@example.org");
  // phone and address are required: the browser asks for them, and so does the server
  for (const label of ["Telefon", "Straße und Hausnummer", "PLZ", "Ort"]) await expect(page.getByLabel(label, { exact: true })).toHaveAttribute("required", "");
  await page.getByLabel(/Ich bin einverstanden/).check();
  await page.locator("form [required]").evaluateAll((fields) => fields.forEach((f) => f.removeAttribute("required")));
  await page.waitForTimeout(3200); // the form rejects submissions faster than a human
  await page.getByRole("button", { name: "Antrag senden" }).click();
  for (const message of ["Telefon fehlt", "Straße und Hausnummer fehlt", "PLZ fehlt", "Ort fehlt"]) await expect(page.getByText(message).first()).toBeVisible();
  expect(await db.membershipApplication.count({ where: { clubId, email: "erika.probe@example.org" } })).toBe(0);
  await page.getByLabel("Telefon", { exact: true }).fill("0664 1234567");
  await page.getByLabel("Straße und Hausnummer", { exact: true }).fill("Dorfplatz 3");
  await page.getByLabel("PLZ", { exact: true }).fill("4020");
  await page.getByLabel("Ort", { exact: true }).fill("Grünbach");
  await page.getByLabel("Mitgliedschaft").selectOption({ label: "Jugend (€ 25,00 im Jahr)" });
  await page.getByLabel("IBAN").fill("AT48 3200 0000 1234 5864");
  await page.getByLabel("Ich erteile dieses SEPA-Lastschrift-Mandat").check();
  await page.getByLabel("Nachricht an den Vorstand (optional)").fill("Ich spiele Flügelhorn.");
  await page.getByLabel(/Ich bin einverstanden/).check();
  await page.waitForTimeout(3200); // the form's time trap refuses instant (bot) submissions
  await page.getByRole("button", { name: "Antrag senden" }).click();
  await expect(page.getByText(/Dein Antrag ist beim Verein angekommen/)).toBeVisible();

  await login(page, CLUB, "obfrau@demo.at");
  await expect(page.getByTestId("dashboard-todo")).toContainText("2 Beitrittsanträge warten");
  await page.goto(`${CLUB}/mitglieder`);
  await page.getByRole("link", { name: "Anträge (2)" }).click();
  const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Erika Probe" }) });
  await expect(card).toContainText("Mandat erteilt, AT48 3200 0000 1234 5864");
  await card.getByRole("button", { name: "Als Mitglied aufnehmen" }).click();
  await expect(page).toHaveURL(/\/mitglieder\/c\w+$/);
  await expect(page.getByText("Erika Probe ist jetzt Mitglied.")).toBeVisible();
  await expect(page.getByText("Aus dem Beitrittsantrag: Ich spiele Flügelhorn.")).toBeVisible();
  await expect(page.getByText("Kategorie Jugend")).toBeVisible();
  const member = await db.member.findFirstOrThrow({ where: { clubId, email: "erika.probe@example.org" } });
  expect(member.sepaMandateOnline).toBe(true);
  expect(member.sepaMandateRef).toBeTruthy();
  expect(await db.membershipApplication.count({ where: { clubId, email: "erika.probe@example.org" } })).toBe(0);
});

test("Gruppen: Gruppentermine sehen nur die Mitglieder der Gruppe", async ({ browser }) => {
  const board = await browser.newPage();
  await login(board, CLUB, "obfrau@demo.at");
  await board.goto(`${CLUB}/mitglieder`);
  await board.getByRole("link", { name: "Gruppen" }).click();
  await board.getByLabel("Name").fill("Testgruppe");
  await board.getByRole("button", { name: "Gruppe anlegen" }).click();
  await expect(board.getByRole("heading", { name: "Testgruppe" })).toBeVisible();
  await board.getByLabel("Hofer Michael").check();
  await board.getByRole("button", { name: "Mitglieder speichern" }).click();
  await expect(board.getByText("Testgruppe: 1 Mitglieder.")).toBeVisible();

  await board.goto(`${CLUB}/events/neu`);
  await board.getByLabel("Titel").fill("Testgruppen-Probe");
  await board.getByLabel("Beginn").fill(`${year + 1}-01-15T19:00`);
  await board.getByLabel("Für wen").selectOption({ label: "Nur Testgruppe" });
  await board.getByRole("button", { name: "Termin anlegen" }).click();
  await expect(board.locator("li").filter({ hasText: "Testgruppen-Probe" }).getByText("Testgruppe", { exact: true })).toBeVisible();

  // the member list filters by group
  await board.goto(`${CLUB}/mitglieder`);
  await board.getByLabel("Gruppe").selectOption({ label: "Jugend" });
  await board.getByRole("button", { name: "Anzeigen" }).click();
  await expect(board.getByRole("link", { name: "Wagner Lena" })).toBeVisible();
  await expect(board.getByRole("link", { name: "Hofer Michael" })).toHaveCount(0);
  await board.close();

  const member = await browser.newPage();
  await login(member, CLUB, "mitglied@demo.at"); // Lena Wagner, in "Jugend", not in "Testgruppe"
  await expect(member.getByText("Jugendprobe")).toBeVisible();
  await expect(member.getByText("Testgruppen-Probe")).toHaveCount(0);
  await member.close();
});

test("Dienstplan: Mitglied trägt sich ein, Vorstand sieht es und legt Dienste an", async ({ browser }) => {
  const member = await browser.newPage();
  await login(member, CLUB, "mitglied@demo.at");
  const shifts = member.getByTestId("member-shifts");
  await expect(shifts).toContainText("Ausschank");
  await shifts.getByRole("button", { name: "Eintragen für Abbau Frühschoppen beim Feuerwehrfest" }).click();
  await expect(member.getByText(/Du bist für „Abbau“ eingetragen/)).toBeVisible();
  await expect(shifts.getByRole("button", { name: "Austragen aus Abbau Frühschoppen beim Feuerwehrfest" })).toBeVisible();
  await member.close();

  const board = await browser.newPage();
  await login(board, CLUB, "obfrau@demo.at");
  await board.goto(`${CLUB}/events`);
  const fest = board.locator("li").filter({ hasText: "Frühschoppen beim Feuerwehrfest" });
  await expect(fest.getByText("Dienste 4/9 besetzt")).toBeVisible();
  await fest.getByRole("link", { name: "Dienstplan" }).click();
  await expect(board.locator("section").filter({ has: board.getByRole("heading", { name: "Abbau" }) })).toContainText("Lena Wagner");

  await board.getByLabel("Dienst", { exact: true }).fill("Getränkelieferung");
  await board.getByLabel("Anzahl Personen").fill("1");
  await board.getByRole("button", { name: "Dienst anlegen" }).click();
  const delivery = board.locator("section").filter({ has: board.getByRole("heading", { name: "Getränkelieferung" }) });
  await expect(delivery).toContainText("1 Platz frei");
  await delivery.getByLabel("Mitglied für Getränkelieferung eintragen").selectOption({ label: "Berger Thomas" });
  await delivery.getByRole("button", { name: "Eintragen" }).click();
  await expect(delivery).toContainText("voll besetzt");
  await board.close();
});

test("Jubiläen und Ehrungen", async ({ page }) => {
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/mitglieder`);
  await page.getByRole("link", { name: "Jubiläen" }).click();
  const row = page.getByTestId("jubilee-row").filter({ hasText: "Leitner Franz" });
  await expect(row).toContainText("15 Jahre Mitglied");
  await row.getByRole("button", { name: "Als Ehrung eintragen" }).click();
  await expect(row.getByRole("button", { name: "Als Ehrung eintragen" })).toHaveCount(0);
  await expect(row).toContainText(/15 Jahre Mitglied.*15 Jahre Mitglied/);

  const pichler = await db.member.findFirstOrThrow({ where: { clubId, lastName: "Pichler" } });
  await page.goto(`${CLUB}/mitglieder/${pichler.id}`);
  await expect(page.getByTestId("member-honors")).toContainText("Ehrennadel in Gold");

  // switched off in the settings, the feature disappears
  await page.goto(`${CLUB}/einstellungen`);
  await page.getByLabel("Jubiläen und Ehrungen").uncheck();
  await page.getByRole("button", { name: "Zusatzfunktionen speichern" }).click();
  await expect(page.getByText("Zusatzfunktionen gespeichert.")).toBeVisible();
  await page.goto(`${CLUB}/mitglieder`);
  await expect(page.getByRole("link", { name: "Jubiläen" })).toHaveCount(0);
  const res = await page.goto(`${CLUB}/mitglieder/jubilaeen`);
  expect(res?.status()).toBe(404);
});

test("Budget: Plan und Ist, bearbeiten und als PDF", async ({ page }) => {
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/finanzen`);
  await page.getByRole("link", { name: "Budget" }).click();
  await expect(page.getByRole("heading", { name: `Budget ${year}` })).toBeVisible();
  const material = page.getByTestId("budget-row").filter({ hasText: "Material" });
  await expect(material).toContainText(/€\s800,00/);
  const subsidy = page.getByTestId("budget-row").filter({ hasText: "Förderung" });
  await expect(subsidy).toContainText("100 %");

  await page.getByRole("link", { name: "Budget bearbeiten" }).click();
  await page.getByLabel("Plan Material").fill("950");
  await page.getByRole("button", { name: "Budget speichern" }).click();
  await expect(page.getByText(`Budget ${year} gespeichert.`)).toBeVisible();
  await page.goto(`${CLUB}/finanzen/budget?jahr=${year}`);
  await expect(page.getByTestId("budget-row").filter({ hasText: "Material" })).toContainText(/€\s950,00/);

  const pdf = await browserFetch(page, `/api/finanzen/budget?jahr=${year}`);
  expect(pdf.status).toBe(200);
  expect(pdf.head).toBe("%PDF-");
});

test("App: Manifest, Symbol, Service Worker und Schalter für Benachrichtigungen", async ({ page, context }) => {
  await page.goto(`${CLUB}/login`);
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(manifestHref).toBe("/app.webmanifest");
  const manifest = await browserFetch(page, "/app.webmanifest");
  expect(manifest.status).toBe(200);
  expect(JSON.parse(manifest.text)).toMatchObject({ name: "Musikverein Grünbach", display: "standalone" });
  const icon = await browserFetch(page, "/api/app-icon?size=192");
  expect(icon.type).toBe("image/png");
  const sw = await browserFetch(page, "/sw.js");
  expect(sw.status).toBe(200);
  expect(sw.text).toContain("showNotification");

  await context.grantPermissions(["notifications"]);
  await login(page, CLUB, "mitglied@demo.at");
  // the panel always ends in a state the person can act on – which one depends on the browser: the button
  // (full Chromium), "blocked" (headless shells report notifications as denied), "not supported" or the iPhone hint.
  // Never "checking" forever. toContainText shows the actual text if this fails.
  const toggle = page.getByTestId("push-toggle");
  await expect(toggle).not.toContainText("Wird geprüft", { timeout: 10_000 });
  await expect(toggle).toContainText(
    /Benachrichtigungen einschalten|Mitteilungen sind für diese Seite blockiert|unterstützt keine Benachrichtigungen|Zum Home-Bildschirm/,
  );
});

test("Plattform-Verwaltung zeigt den Stand der Datensicherung", async ({ page }) => {
  await useAdminSession(page);
  await page.goto(`${ADMIN}/admin`);
  await expect(page.getByTestId("backup-status")).toContainText("Datensicherung:");
});
