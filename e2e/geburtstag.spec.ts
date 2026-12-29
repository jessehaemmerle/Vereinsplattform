import { test } from "@playwright/test";
import { testDb } from "./db";
import { CLUB, expect, login } from "./helpers";

// Birthday greetings. Three things have to come together: the club switches them on (settings), the board ticks
// "Geburtstagsmail versenden" at the member, and the greeting itself is a template under "Nachrichten".
// The sending is a background job (src/lib/birthday-mails.ts) and is not driven from here.
const db = testDb();
const slug = "musikverein-gruenbach";
const stamp = Date.now();
const lastName = `Geburtstag ${stamp}`;
let clubId = "";

async function reset() {
  const club = await db.club.update({ where: { slug }, data: { birthdayMails: false } });
  clubId = club.id;
  await db.member.deleteMany({ where: { clubId, lastName } });
  await db.member.updateMany({ where: { clubId }, data: { birthdayMail: false } });
  await db.emailTemplate.deleteMany({ where: { clubId, OR: [{ purpose: "BIRTHDAY" }, { name: `Sonstige ${stamp}` }] } });
}
test.beforeAll(reset);
test.afterAll(async () => {
  await reset();
  await db.$disconnect();
});

test("Verein schaltet die Geburtstagsgrüße ein; ohne Haken am Mitglied geht nichts hinaus", async ({ page }) => {
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/einstellungen`);
  const box = page.getByLabel(/Mitgliedern am Geburtstag automatisch per E-Mail gratulieren/);
  await expect(box).not.toBeChecked();
  await expect(page.getByTestId("birthday-ticked")).toContainText("Bei noch keinem Mitglied ist „Geburtstagsmail versenden“ angehakt.");
  await box.check();
  await page.getByRole("button", { name: "Vereinsdaten speichern" }).click();
  await expect(page.getByText("Vereinsdaten gespeichert.")).toBeVisible();
  expect((await db.club.findUniqueOrThrow({ where: { slug } })).birthdayMails).toBe(true);
  // switching the club on ticks nobody
  expect(await db.member.count({ where: { clubId, birthdayMail: true } })).toBe(0);
});

test("Haken „Geburtstagsmail versenden“ beim Anlegen und Bearbeiten eines Mitglieds", async ({ page }) => {
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/mitglieder/neu`);
  await page.getByLabel("Vorname").fill("Gundi");
  await page.getByLabel("Nachname").fill(lastName);
  await page.getByLabel("E-Mail").fill(`gundi${stamp}@demo.at`);
  await page.getByLabel("Geburtstag", { exact: true }).fill("1975-05-20");
  const tick = page.getByLabel("Geburtstagsmail versenden");
  // not ticked unless the board ticks it
  await expect(tick).not.toBeChecked();
  await tick.check();
  await page.getByRole("button", { name: "Mitglied anlegen" }).click();
  await expect(page.getByRole("heading", { name: `Gundi ${lastName}`, exact: true })).toBeVisible();
  await expect(page.getByText("wird gesendet")).toBeVisible();
  const member = await db.member.findFirstOrThrow({ where: { clubId, lastName } });
  expect(member.birthdayMail).toBe(true);

  await page.goto(`${CLUB}/einstellungen`);
  await expect(page.getByTestId("birthday-ticked")).toContainText("Bei 1 Mitglied ist „Geburtstagsmail versenden“ angehakt.");

  await page.goto(`${CLUB}/mitglieder/${member.id}/bearbeiten`);
  await expect(page.getByLabel("Geburtstagsmail versenden")).toBeChecked();
  await page.getByLabel("Geburtstagsmail versenden").uncheck();
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  // back on the member's page (the edit page has a heading with the name too)
  await expect(page).toHaveURL(new RegExp(`/mitglieder/${member.id}$`));
  await expect(page.getByText("wird gesendet")).toHaveCount(0);
  expect((await db.member.findUniqueOrThrow({ where: { id: member.id } })).birthdayMail).toBe(false);
});

test("Der Geburtstagsgruß ist eine Vorlage unter Nachrichten: bearbeitbar, nicht löschbar", async ({ page }) => {
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/nachrichten`);
  // there from the start, with the standard greeting
  await page.getByRole("link", { name: "Geburtstagsgruß", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Geburtstagsgruß bearbeiten" })).toBeVisible();
  await expect(page.getByLabel("Betreff")).toHaveValue("Alles Gute zum Geburtstag, {{vorname}}!");
  await expect(page.getByLabel("Text")).toHaveValue(/alles Gute zum Geburtstag!/);
  await expect(page.getByLabel("Name der Vorlage")).toHaveAttribute("readonly", "");
  await expect(page.getByRole("button", { name: "Löschen" })).toHaveCount(0);

  await page.getByLabel("Betreff").fill("Hoch soll {{vorname}} leben!");
  await page.getByLabel("Text").fill("Servus {{vorname}} {{nachname}},\n\nder {{verein}} gratuliert herzlich.");
  await page.getByRole("button", { name: "Vorlage speichern" }).click();
  await expect(page.getByText("Vorlage gespeichert.")).toBeVisible();
  const template = await db.emailTemplate.findUniqueOrThrow({ where: { clubId_purpose: { clubId, purpose: "BIRTHDAY" } } });
  // a form sends line breaks as CR LF
  expect([template.name, template.subject, template.body.replace(/\r\n/g, "\n")]).toEqual([
    "Geburtstagsgruß",
    "Hoch soll {{vorname}} leben!",
    "Servus {{vorname}} {{nachname}},\n\nder {{verein}} gratuliert herzlich.",
  ]);

  // the settings lead to it
  await page.goto(`${CLUB}/einstellungen`);
  await page.getByRole("link", { name: /Nachrichten → Vorlagen → Geburtstagsgruß/ }).click();
  await expect(page).toHaveURL(new RegExp(`/nachrichten/vorlagen/${template.id}$`));

  // a delete request for it, sent from the form of another template, is refused
  const other = await db.emailTemplate.create({ data: { clubId, name: `Sonstige ${stamp}`, subject: "x", body: "y" } });
  await page.goto(`${CLUB}/nachrichten/vorlagen/${other.id}`);
  await page.locator('input[name="id"]').evaluate((el: HTMLInputElement, id) => (el.value = id), template.id);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Löschen" }).click();
  await expect(page.getByText("Diese Vorlage gehört fest zu den Geburtstagsgrüßen und lässt sich nicht löschen.")).toBeVisible();
  expect(await db.emailTemplate.count({ where: { id: template.id } })).toBe(1);
});

test("Nur der Vereins-Admin sieht die Einstellung", async ({ page }) => {
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/einstellungen`);
  await expect(page.getByLabel(/Mitgliedern am Geburtstag/)).toHaveCount(0);
});
