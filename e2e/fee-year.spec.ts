import { test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CLUB, expect, login } from "./helpers";

// Fee year: start the next one early (all fees open again), undo it, reach the fee invoices. Requires the demo seed.
const db = new PrismaClient();
const year = new Date().getFullYear();
const slug = "musikverein-gruenbach";

test.beforeEach(async () => {
  await db.club.update({ where: { slug }, data: { feeYear: null } });
});
test.afterAll(async () => {
  await db.club.update({ where: { slug }, data: { feeYear: null } });
  await db.$disconnect();
});

test("Bezahlstatus zurücksetzen beginnt das nächste Beitragsjahr und lässt sich rückgängig machen", async ({ page }) => {
  const club = await db.club.findUniqueOrThrow({ where: { slug } });
  const paidBefore = await db.member.count({ where: { clubId: club.id, status: { not: "AUSGETRETEN" }, fee: { gt: 0 }, feePaidYear: year } });
  expect(paidBefore).toBeGreaterThan(0);
  const bookings = await db.transaction.count({ where: { clubId: club.id } });

  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/mitglieder`);
  const panel = page.getByRole("region", { name: `Beitragsjahr ${year}` });
  await expect(panel.getByTestId("fee-year-summary")).toContainText(`${paidBefore} von`);

  page.once("dialog", (d) => d.accept());
  await panel.getByRole("button", { name: `Bezahlstatus zurücksetzen (${year + 1} beginnen)` }).click();
  await expect(page.getByText(`Beitragsjahr ${year + 1} begonnen.`)).toBeVisible();
  const next = page.getByRole("region", { name: `Beitragsjahr ${year + 1}` });
  await expect(next.getByTestId("fee-year-summary")).toContainText("0 von");
  await expect(page.getByRole("table").getByText("bezahlt", { exact: true })).toHaveCount(0);
  // nothing was deleted
  expect(await db.transaction.count({ where: { clubId: club.id } })).toBe(bookings);
  expect(await db.member.count({ where: { clubId: club.id, feePaidYear: year } })).toBeGreaterThanOrEqual(paidBefore);

  // the same panel sits on the finance page, with the way to the fee invoices
  await page.goto(`${CLUB}/finanzen`);
  await next.getByRole("link", { name: "Beitragsrechnungen" }).click();
  await expect(page.getByRole("heading", { name: `Beitragsrechnungen ${year + 1}` })).toBeVisible();

  await page.goto(`${CLUB}/mitglieder`);
  page.once("dialog", (d) => d.accept());
  await next.getByRole("button", { name: `Zurück zu ${year}` }).click();
  await expect(page.getByText(`Zurück auf das Beitragsjahr ${year}.`)).toBeVisible();
  await expect(panel.getByTestId("fee-year-summary")).toContainText(`${paidBefore} von`);
});

test("ein Mitglied kann den Bezahlstatus nicht zurücksetzen", async ({ page }) => {
  await login(page, CLUB, "mitglied@demo.at");
  await page.goto(`${CLUB}/mitglieder`);
  await expect(page.getByRole("button", { name: /Bezahlstatus zurücksetzen/ })).toHaveCount(0);
});
