import { test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CLUB, browserFetch, expect, login } from "./helpers";

// Fee categories, RSVP/attendance, inventory and general meetings. Requires the demo seed.
const db = new PrismaClient();
const slug = "musikverein-gruenbach";
let clubId = "";

/** Removes what the tests create, so they can run again and leave the demo data as it was. */
async function cleanUp() {
  clubId = (await db.club.findUniqueOrThrow({ where: { slug } })).id;
  await db.feeCategory.deleteMany({ where: { clubId, name: "Familie" } });
  await db.inventoryItem.deleteMany({ where: { clubId, name: "Flügelhorn" } });
  const meetings = await db.meeting.findMany({ where: { clubId, title: "Außerordentliche GV" } });
  await db.meeting.deleteMany({ where: { id: { in: meetings.map((m) => m.id) } } });
  await db.event.deleteMany({ where: { id: { in: meetings.map((m) => m.eventId).filter((id): id is string => !!id) } } });
}

test.beforeAll(cleanUp);
test.afterAll(async () => {
  await cleanUp();
  // restore the demo amounts
  const adults = await db.feeCategory.findFirst({ where: { clubId, name: "Erwachsene" } });
  if (adults) {
    await db.feeCategory.update({ where: { id: adults.id }, data: { amount: 40 } });
    await db.member.updateMany({ where: { feeCategoryId: adults.id }, data: { fee: 40 } });
  }
  await db.$disconnect();
});

test("Beitragskategorie: Betrag ändern passt alle Mitglieder an", async ({ page }) => {
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/mitglieder`);
  await page.getByRole("link", { name: "Beitragskategorien" }).click();
  await expect(page.getByRole("heading", { name: /Erwachsene · €\s40,00/ })).toBeVisible();

  const panel = page.locator("section").filter({ has: page.getByRole("heading", { name: /^Erwachsene/ }) });
  await panel.getByLabel("Jahresbeitrag (EUR)").fill("45");
  await panel.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText(/Mitglieder zahlen jetzt €\s45,00/)).toBeVisible();
  const count = await db.member.count({ where: { clubId, feeCategory: { name: "Erwachsene" } } });
  expect(await db.member.count({ where: { clubId, feeCategory: { name: "Erwachsene" }, fee: 45 } })).toBe(count);

  const add = page.locator("section", { hasText: "Neue Kategorie" });
  await add.getByLabel("Name").fill("Familie");
  await add.getByLabel("Jahresbeitrag (EUR)").fill("70");
  await add.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByText(/„Familie“ gespeichert: 0 Mitglieder/)).toBeVisible();
});

test("Zu- und Absagen im Mitgliederbereich, Anwesenheit und Statistik beim Vorstand", async ({ page, browser }) => {
  await login(page, CLUB, "mitglied@demo.at");
  await page.goto(`${CLUB}/mein-bereich`);
  const answer = page.getByRole("form", { name: "Antwort zu Gesamtprobe" });
  await answer.getByLabel("Kommentar").fill("bringe Noten mit");
  await answer.getByRole("button", { name: "Ich komme", exact: true }).click();
  await expect(answer.getByRole("button", { name: "Ich komme", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Bei dir ausgeliehen")).toBeVisible();
  await expect(page.getByText("Tenorhorn")).toBeVisible();

  const board = await browser.newPage();
  await login(board, CLUB, "obfrau@demo.at");
  await board.goto(`${CLUB}/events`);
  const row = board.locator("li", { hasText: "Gesamtprobe" });
  await expect(row.getByText(/3 zugesagt, 1 abgesagt/)).toBeVisible();
  await row.getByRole("link", { name: "Teilnahme" }).click();
  await expect(board.getByTestId("rsvp-summary")).toContainText("3 zugesagt");
  await expect(board.getByText("„bringe Noten mit“")).toBeVisible();
  await board.getByLabel("Hofer Michael").check();
  await board.getByRole("button", { name: "Anwesenheit speichern" }).click();
  await expect(board.getByText(/Anwesenheit gespeichert: 4 von/)).toBeVisible();

  await board.goto(`${CLUB}/events/statistik`);
  await expect(board.getByRole("heading", { name: /Anwesenheit \d{4}/ })).toBeVisible();
  await expect(board.getByRole("row", { name: /Wagner Lena/ })).toBeVisible();
  await board.close();
});

test("Inventar: anlegen, verleihen, beim Mitglied sehen, zurücknehmen", async ({ page }) => {
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/inventar`);
  await expect(page.getByRole("row", { name: /Tenorhorn.*Lena Wagner/ })).toBeVisible();
  await page.getByRole("link", { name: "Gegenstand anlegen" }).click();
  await page.getByLabel("Bezeichnung").fill("Flügelhorn");
  await page.getByLabel("Kategorie").fill("Instrumente");
  await page.getByLabel("Inventar- oder Seriennummer").fill("7");
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Flügelhorn" })).toBeVisible();

  await page.getByLabel("An Mitglied").selectOption({ label: "Moser Lukas" });
  await page.getByRole("button", { name: "Verleihen" }).click();
  await expect(page.getByTestId("current-loan")).toContainText("Lukas Moser");

  const moser = await db.member.findFirstOrThrow({ where: { clubId, lastName: "Moser" } });
  await page.goto(`${CLUB}/mitglieder/${moser.id}`);
  await expect(page.getByTestId("member-loans")).toContainText("Flügelhorn");
  await page
    .getByTestId("member-loans")
    .getByRole("link", { name: /Flügelhorn/ })
    .click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Als zurückgegeben markieren" }).click();
  await expect(page.getByText("„Flügelhorn“ zurückgenommen.")).toBeVisible();
  await expect(page.getByLabel("An Mitglied")).toBeVisible();
});

test("Versammlung: anlegen, Frist, Beschluss, Protokoll als PDF, Beschlusssammlung", async ({ page }) => {
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/versammlungen`);
  await page.getByRole("link", { name: "Versammlung anlegen" }).click();
  await page.getByLabel("Titel").fill("Außerordentliche GV");
  const inFiveDays = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  await page.getByLabel("Beginn").fill(`${inFiveDays}T19:00`);
  await page.getByLabel("Ort").fill("Probelokal");
  await expect(page.getByLabel("Tagesordnung")).toHaveValue(/Neuwahl des Vorstands/);
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByRole("heading", { name: "Außerordentliche GV" })).toBeVisible();
  await expect(page.getByText(/Einladungsfrist von 14 Tagen ist schon vorbei/)).toBeVisible();

  await page.getByLabel("Beschluss").fill("Die Proben finden ab Jänner mittwochs statt.");
  await page.getByLabel("Dafür").fill("20");
  await page.getByLabel("Dagegen").fill("2");
  await page.getByRole("button", { name: "Beschluss festhalten" }).click();
  await expect(page.getByText("Beschluss festgehalten.")).toBeVisible();
  await expect(page.getByText("20 dafür, 2 dagegen, 0 Enthaltungen")).toBeVisible();

  await page.getByLabel("Protokoll").fill("Anwesend: 22 Mitglieder.\nDie Versammlung ist beschlussfähig.");
  await page.getByRole("button", { name: "Protokoll speichern" }).click();
  await expect(page.getByText("Protokoll gespeichert.")).toBeVisible();

  const meeting = await db.meeting.findFirstOrThrow({ where: { clubId, title: "Außerordentliche GV" } });
  expect(meeting.eventId).not.toBeNull();
  const pdf = await browserFetch(page, `/api/versammlungen/${meeting.id}/protokoll`);
  expect(pdf.status).toBe(200);
  expect(pdf.type).toBe("application/pdf");
  expect(pdf.head).toBe("%PDF-");

  await page.goto(`${CLUB}/versammlungen/beschluesse?q=mittwochs`);
  await expect(page.getByRole("row", { name: /mittwochs/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /entlastet/ })).toHaveCount(0);
});

test("Kalender-Abo per Klick und Mitglied ohne Zugriff auf Versammlungen", async ({ page }) => {
  await login(page, CLUB, "mitglied@demo.at");
  await page.goto(`${CLUB}/mein-bereich`);
  await expect(page.getByRole("link", { name: "Im Kalender abonnieren" })).toHaveAttribute("href", /^webcal:\/\/.+\/api\/kalender\/.+\.ics$/);
  const res = await page.goto(`${CLUB}/versammlungen`);
  expect(res?.url()).not.toContain("/versammlungen");
});
