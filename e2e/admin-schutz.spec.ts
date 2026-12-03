import { test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CLUB, expect, login } from "./helpers";

// Club admins are equals: one cannot demote or remove another; an admin steps down themself.
const db = new PrismaClient();
const stamp = Date.now();
const email = `zweitadmin${stamp}@demo.at`;
const name = `Zora Zweit ${stamp}`;

test.afterAll(async () => {
  await db.user.deleteMany({ where: { email: { in: [email, `offen${stamp}@demo.at`] } } });
  await db.$disconnect();
});

test("Ein Vereins-Admin kann einen anderen nicht herabstufen; die Rolle gibt man selbst ab", async ({ page, browser }) => {
  const obfrau = await db.user.findUniqueOrThrow({ where: { email: "obfrau@demo.at" } });
  expect(obfrau.role).toBe("ADMIN");
  const second = await db.user.create({ data: { email, name, role: "VORSTAND", clubId: obfrau.clubId, passwordHash: obfrau.passwordHash } });

  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/einstellungen`);
  // alone at the top: nothing to give up
  await expect(page.getByRole("button", { name: "Admin-Rolle abgeben" })).toHaveCount(0);
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row.getByLabel(`Rolle von ${name}`)).toBeVisible();

  // the page is open, meanwhile the colleague becomes admin: the old form must not take the role away again
  await db.user.update({ where: { id: second.id }, data: { role: "ADMIN" } });
  await row.getByLabel(`Rolle von ${name}`).selectOption("MITGLIED");
  await row.getByRole("button", { name: "Ändern" }).click();
  await expect(page.getByText(`${name} ist Vereins-Admin. Diese Rolle kann nur die Person selbst abgeben oder der Plattform-Betreiber ändern.`)).toBeVisible();
  expect((await db.user.findUniqueOrThrow({ where: { id: second.id } })).role).toBe("ADMIN");

  // now the row offers no change any more, and there is someone to hand over to
  await page.goto(`${CLUB}/einstellungen`);
  await expect(page.getByRole("listitem").filter({ hasText: name }).getByText("Kann die Rolle nur selbst abgeben")).toBeVisible();
  await expect(page.getByLabel(`Rolle von ${name}`)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Admin-Rolle abgeben" })).toBeVisible();

  // the second admin steps down herself
  const own = await (await browser.newContext()).newPage();
  await login(own, CLUB, email);
  await own.goto(`${CLUB}/einstellungen`);
  own.once("dialog", (d) => d.accept());
  await own.getByRole("button", { name: "Admin-Rolle abgeben" }).click();
  await expect(own).toHaveURL(/\/login/);
  expect((await db.user.findUniqueOrThrow({ where: { id: second.id } })).role).toBe("VORSTAND");
  expect(await db.session.count({ where: { userId: second.id } })).toBe(0);
  expect((await db.user.findUniqueOrThrow({ where: { id: obfrau.id } })).role).toBe("ADMIN");
});

test("Eine noch offene Admin-Einladung lässt sich zurücknehmen", async ({ page }) => {
  const obfrau = await db.user.findUniqueOrThrow({ where: { email: "obfrau@demo.at" } });
  // invited as admin to a mistyped address: nobody has set a password yet
  const invited = await db.user.create({ data: { email: `offen${stamp}@demo.at`, name: `Otto Offen ${stamp}`, role: "ADMIN", clubId: obfrau.clubId } });
  await db.token.create({
    data: { userId: invited.id, purpose: "PASSWORD_SETUP", tokenHash: `test-${stamp}`, expiresAt: new Date(Date.now() + 7 * 86_400_000) },
  });

  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/einstellungen`);
  const row = page.getByRole("listitem").filter({ hasText: invited.name });
  await expect(row.getByText("Einladung offen")).toBeVisible();
  // an open invitation does not count as someone to hand over to
  await expect(page.getByRole("button", { name: "Admin-Rolle abgeben" })).toHaveCount(0);
  await row.getByLabel(`Rolle von ${invited.name}`).selectOption("MITGLIED");
  await row.getByRole("button", { name: "Ändern" }).click();
  await expect(page.getByText(`Zugang von ${invited.name} entfernt.`)).toBeVisible();
  expect(await db.user.count({ where: { id: invited.id } })).toBe(0);
  // the link in the wrong mailbox is worthless now
  expect(await db.token.count({ where: { tokenHash: `test-${stamp}` } })).toBe(0);
});
