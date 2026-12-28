import { test } from "@playwright/test";
import { testDb } from "./db";
import { CLUB, expect, login } from "./helpers";

// Birthday greetings: a club switches them on with a tick in its settings. The sending itself is a background
// job (src/lib/birthday-mails.ts); here: the setting, who may change it, and that it is off unless chosen.
const db = testDb();
const slug = "musikverein-gruenbach";
const off = () => db.club.update({ where: { slug }, data: { birthdayMails: false, birthdayText: null } });

test.beforeAll(off);
test.afterAll(async () => {
  await off();
  await db.$disconnect();
});

test("Geburtstagsgrüße: per Haken einschalten, eigener Text, wieder ausschalten", async ({ page }) => {
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/einstellungen`);
  const box = page.getByLabel(/Mitgliedern am Geburtstag automatisch per E-Mail gratulieren/);
  await expect(box).not.toBeChecked();
  // the standard greeting is shown as a hint of what goes out
  await expect(page.getByLabel("Eigener Text (optional)")).toHaveAttribute("placeholder", /alles Gute zum Geburtstag/);

  await box.check();
  await page.getByRole("button", { name: "Vereinsdaten speichern" }).click();
  await expect(page.getByText("Vereinsdaten gespeichert.")).toBeVisible();
  let club = await db.club.findUniqueOrThrow({ where: { slug } });
  expect([club.birthdayMails, club.birthdayText]).toEqual([true, null]);

  await page.getByLabel("Eigener Text (optional)").fill("Servus {{vorname}}, der {{verein}} gratuliert!");
  await page.getByRole("button", { name: "Vereinsdaten speichern" }).click();
  await expect(page.getByText("Vereinsdaten gespeichert.")).toBeVisible();
  await page.reload();
  await expect(box).toBeChecked();
  await expect(page.getByLabel("Eigener Text (optional)")).toHaveValue("Servus {{vorname}}, der {{verein}} gratuliert!");

  await box.uncheck();
  await page.getByRole("button", { name: "Vereinsdaten speichern" }).click();
  await expect(page.getByText("Vereinsdaten gespeichert.")).toBeVisible();
  club = await db.club.findUniqueOrThrow({ where: { slug } });
  // the text stays for the next time, the greetings are off
  expect([club.birthdayMails, club.birthdayText]).toEqual([false, "Servus {{vorname}}, der {{verein}} gratuliert!"]);
});

test("Nur der Vereins-Admin sieht die Einstellung", async ({ page }) => {
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/einstellungen`);
  await expect(page.getByLabel(/Mitgliedern am Geburtstag/)).toHaveCount(0);
});
