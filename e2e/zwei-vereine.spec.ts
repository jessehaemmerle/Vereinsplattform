import { test, type Page } from "@playwright/test";
import { testDb } from "./db";
import { ADMIN, CLUB, OTHER_CLUB, expect, login, useAdminSession } from "./helpers";

// One e-mail address, a function in several clubs: each club has its own login for it (own password, own second
// factor), and nothing done in one club reaches the login in the other. Requires the demo seed.
const db = testDb();
const stamp = Date.now();
const email = `doppelt${stamp}@demo.at`;
const slug = `doppel-${stamp}`;
const OTHER_PASSWORD = "anderes-passwort-456";

/** Fills the invitation form on the settings page (the page has other forms with a field "Name"). */
async function invite(page: Page, role: string) {
  const form = page.locator("form", { has: page.getByRole("button", { name: "Einladung senden" }) });
  await form.getByLabel("Name", { exact: true }).fill("Dora Doppelt");
  await form.getByLabel("E-Mail", { exact: true }).fill(email);
  await form.getByLabel("Rolle", { exact: true }).selectOption(role);
  await form.getByRole("button", { name: "Einladung senden" }).click();
}

test.afterAll(async () => {
  await db.club.deleteMany({ where: { slug } });
  await db.user.deleteMany({ where: { email } });
  await db.$disconnect();
});

test("Dieselbe E-Mail-Adresse ist in zwei Vereinen Kassier und Vereins-Admin, mit getrennten Zugängen", async ({ page, browser }) => {
  const [music, sport] = await Promise.all([
    db.club.findUniqueOrThrow({ where: { slug: "musikverein-gruenbach" } }),
    db.club.findUniqueOrThrow({ where: { slug: "sportunion-tal" } }),
  ]);

  // club one invites the address as treasurer
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/einstellungen`);
  await invite(page, "KASSIER");
  await expect(page.getByText(`Einladung an ${email} gesendet.`)).toBeVisible();

  // club two invites the same address as admin – this used to be refused ("gehört zu einem anderen Verein")
  const other = await (await browser.newContext()).newPage();
  await login(other, OTHER_CLUB, "obmann@demo.at");
  await other.goto(`${OTHER_CLUB}/einstellungen`);
  await invite(other, "ADMIN");
  await expect(other.getByText(`Einladung an ${email} gesendet.`)).toBeVisible();

  const accounts = await db.user.findMany({ where: { email }, orderBy: { createdAt: "asc" } });
  expect(accounts.map((a) => [a.clubId, a.role])).toEqual([
    [music.id, "KASSIER"],
    [sport.id, "ADMIN"],
  ]);
  // within one club the address still exists once
  await invite(page, "VORSTAND");
  await expect(page.getByText("Diese Person hat bereits einen Vorstandszugang.")).toBeVisible();

  // each login gets its own password (as the person would set it through the two invitation links)
  const hashes = await Promise.all(
    ["obfrau@demo.at", "obmann@demo.at"].map(async (e) => (await db.user.findFirstOrThrow({ where: { email: e } })).passwordHash),
  );
  const { hash } = await import("bcryptjs");
  await db.user.update({ where: { id: accounts[0].id }, data: { passwordHash: hashes[0] } }); // demo password
  await db.user.update({ where: { id: accounts[1].id }, data: { passwordHash: await hash(OTHER_PASSWORD, 4) } });

  // the password of club one opens club one only
  const dora = await (await browser.newContext()).newPage();
  await login(dora, OTHER_CLUB, email, undefined, false);
  await expect(dora.getByText("E-Mail oder Passwort stimmen nicht.")).toBeVisible();
  await login(dora, CLUB, email);
  await expect(dora.getByText("Kassier", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  // the session of club one is no session in club two
  await dora.goto(`${OTHER_CLUB}/dashboard`);
  await expect(dora).toHaveURL(/\/login/);
  await login(dora, OTHER_CLUB, email, OTHER_PASSWORD);
  await expect(dora.getByText("Vereins-Admin", { exact: true }).filter({ visible: true }).first()).toBeVisible();

  // "Passwort vergessen" in club one issues a link for the login of club one only
  const fresh = await (await browser.newContext()).newPage();
  await fresh.goto(`${CLUB}/passwort-vergessen`);
  await fresh.getByLabel("E-Mail").fill(email);
  await fresh.getByRole("button", { name: /senden|anfordern|zurücksetzen/i }).click();
  await expect(fresh.getByText(/Wenn ein Zugang mit dieser Adresse existiert/)).toBeVisible();
  await expect.poll(() => db.token.count({ where: { userId: accounts[0].id, purpose: "PASSWORD_RESET" } })).toBe(1);
  expect(await db.token.count({ where: { userId: accounts[1].id, purpose: "PASSWORD_RESET" } })).toBe(0);
});

test("Der Plattform-Betreiber legt einen Verein mit einer Admin-Adresse an, die es in einem anderen Verein schon gibt", async ({ page }) => {
  await useAdminSession(page);
  await page.goto(`${ADMIN}/admin/vereine/neu`);
  await page.getByLabel("Vereinsname").fill(`Doppel ${stamp}`);
  await page.getByLabel("Subdomain").fill(slug);
  await page.getByLabel("Name", { exact: true }).fill("Maria Huber");
  await page.getByLabel("E-Mail").fill("obfrau@demo.at");
  await page.getByLabel("Einmal-Passwort").check();
  await page.getByRole("button", { name: "Verein anlegen" }).click();
  await expect(page.getByText("Das Einmal-Passwort für den Vereins-Admin steht unten")).toBeVisible();
  const logins = await db.user.findMany({ where: { email: "obfrau@demo.at" }, include: { club: { select: { slug: true } } } });
  expect(logins.map((l) => l.club?.slug).sort()).toEqual([slug, "musikverein-gruenbach"].sort());
  // the existing login is untouched: still its own password, no one-time password
  const old = logins.find((l) => l.club?.slug === "musikverein-gruenbach")!;
  expect([old.mustChangePassword, old.oneTimePasswordEnc]).toEqual([false, null]);
});

test("Zugänge ohne Verein (Plattform-Admins) bleiben untereinander eindeutig", async () => {
  const admin = await db.user.findFirstOrThrow({ where: { isPlatformAdmin: true, clubId: null } });
  await expect(db.user.create({ data: { email: admin.email, name: "Zweiter", isPlatformAdmin: true } })).rejects.toThrow(/Unique constraint/);
});
