import { test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CLUB, expect, login } from "./helpers";

// Behaviour fixed after the code review: left members lose access, amounts with a thousands dot,
// and the lock after a completed audit reaching every older year.
const db = new PrismaClient();
test.afterAll(() => db.$disconnect());

test("Ausgetretenes Mitglied verliert den Zugang sofort", async ({ page, browser }) => {
  const stamp = Date.now();
  const email = `austritt${stamp}@demo.at`;
  const template = await db.user.findUniqueOrThrow({ where: { email: "mitglied@demo.at" } });
  const user = await db.user.create({ data: { email, name: "Anton Austritt", role: "MITGLIED", clubId: template.clubId, passwordHash: template.passwordHash } });
  const member = await db.member.create({ data: { clubId: template.clubId!, userId: user.id, firstName: "Anton", lastName: `Austritt ${stamp}`, email } });

  const own = await (await browser.newContext()).newPage();
  await login(own, CLUB, email);
  await expect(own).toHaveURL(/\/mein-bereich/);

  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/mitglieder/${member.id}/bearbeiten`);
  await page.getByLabel("Status").selectOption("AUSGETRETEN");
  await page.getByRole("button", { name: "Änderungen speichern" }).click();
  await expect(page.getByText("Änderungen gespeichert")).toBeVisible();

  // the open session is gone, and a new login is refused
  await own.goto(`${CLUB}/mein-bereich`);
  await expect(own).toHaveURL(/\/login/);
  expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
  await login(own, CLUB, email, undefined, false);
  await expect(own).toHaveURL(/\/login/);
  await expect(own.getByRole("alert")).toBeVisible();
});

test("Betrag mit Tausenderpunkt wird richtig gebucht", async ({ page }) => {
  const text = `Tausenderpunkt ${Date.now()}`;
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/finanzen/neu`);
  await page.getByLabel("Betrag (EUR)").fill("1.500");
  await page.getByLabel("Kategorie").fill("Spende");
  await page.getByLabel("Beschreibung").fill(text);
  await page.getByRole("button", { name: /speichern|erfassen|anlegen/i }).click();
  await page.waitForURL(/\/finanzen(\?|$)/);
  const tx = await db.transaction.findFirstOrThrow({ where: { description: text } });
  expect(Number(tx.amount)).toBe(1500);
  await db.transaction.delete({ where: { id: tx.id } });
});

test("Nach abgeschlossener Prüfung sind auch die Jahre davor gesperrt", async ({ page }) => {
  const club = await db.club.findUniqueOrThrow({ where: { slug: "musikverein-gruenbach" } });
  const audit = await db.audit.create({ data: { clubId: club.id, year: 2015, completedAt: new Date() } });
  try {
    await login(page, CLUB, "kassier@demo.at");
    for (const date of ["2015-06-01", "2012-03-01"]) {
      await page.goto(`${CLUB}/finanzen/neu`);
      await page.getByLabel("Betrag (EUR)").fill("10");
      await page.getByLabel("Datum").fill(date);
      await page.getByLabel("Kategorie").fill("Spende");
      await page.getByRole("button", { name: /speichern|erfassen|anlegen/i }).click();
      await expect(page.getByText("Das Jahr 2015 ist von den Rechnungsprüfern abgeschlossen")).toBeVisible();
    }
    expect(await db.transaction.count({ where: { clubId: club.id, date: { lt: new Date("2016-01-01") } } })).toBe(0);
    // the year after stays open
    await page.goto(`${CLUB}/finanzen/neu`);
    await page.getByLabel("Betrag (EUR)").fill("10");
    await page.getByLabel("Datum").fill("2016-02-01");
    await page.getByLabel("Kategorie").fill("Spende");
    await page.getByRole("button", { name: /speichern|erfassen|anlegen/i }).click();
    await page.waitForURL(/\/finanzen(\?|$)/);
  } finally {
    await db.transaction.deleteMany({ where: { clubId: club.id, date: { lt: new Date("2017-01-01") } } });
    await db.audit.delete({ where: { id: audit.id } });
  }
});
