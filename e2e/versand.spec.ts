import { test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CLUB, expect, login } from "./helpers";

// Mailings with a line per recipient: who got it, who did not, and sending again to exactly those.
// The test server has no mail server, so every mail "goes out", except to the reserved address @fehler.invalid.
const db = new PrismaClient();
const slug = "musikverein-gruenbach";
const stamp = Date.now();
let clubId = "";
let groupId = "";

test.beforeAll(async () => {
  clubId = (await db.club.findUniqueOrThrow({ where: { slug } })).id;
  const group = await db.group.create({ data: { clubId, name: `Versandtest ${stamp}` } });
  groupId = group.id;
  for (const [firstName, email] of [
    ["Gerda", `gerda${stamp}@demo.at`],
    ["Kurt", `kurt${stamp}@fehler.invalid`],
    ["Hanna", `hanna${stamp}@demo.at`],
  ]) {
    const member = await db.member.create({ data: { clubId, firstName, lastName: `Versand ${stamp}`, email } });
    await db.groupMember.create({ data: { groupId, memberId: member.id } });
  }
});
test.afterAll(async () => {
  await db.emailLog.deleteMany({ where: { clubId, subject: { contains: String(stamp) } } });
  await db.member.deleteMany({ where: { clubId, lastName: `Versand ${stamp}` } });
  await db.group.deleteMany({ where: { id: groupId } });
  await db.$disconnect();
});

test("Rundschreiben: Protokoll je Empfänger, nur Fehlgeschlagene erneut senden", async ({ page }) => {
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/nachrichten`);
  await page.getByLabel(new RegExp(`Versandtest ${stamp} \\(3\\)`)).check();
  await page.getByLabel("Betreff").fill(`Probe ${stamp}`);
  await page.getByLabel("Nachricht").fill("Hallo {{vorname}}, die Probe ist am Freitag.");
  await page.getByRole("button", { name: "Senden" }).click();

  // straight to the log: two went out, one did not
  await expect(page).toHaveURL(/\/nachrichten\/versand\//);
  await expect(page.getByText(/2 von 3 E-Mails gesendet, 1 fehlgeschlagen/)).toBeVisible();
  await expect(page.getByRole("heading", { name: `Probe ${stamp}` })).toBeVisible();
  const kurt = page.getByRole("row", { name: /Kurt Versand/ });
  await expect(kurt.getByText("Fehlgeschlagen")).toBeVisible();
  await expect(kurt.getByText(/550 Postfach nicht gefunden/)).toBeVisible();
  await expect(page.getByRole("row", { name: /Gerda Versand/ }).getByText("Gesendet")).toBeVisible();
  // the failed one is listed first
  await expect(page.getByRole("row").nth(1)).toContainText("Kurt Versand");

  const log = await db.emailLog.findFirstOrThrow({ where: { clubId, subject: `Probe ${stamp}` }, include: { deliveries: true } });
  expect([log.total, log.recipients, log.failed, !!log.finishedAt]).toEqual([3, 2, 1, true]);

  // the address was a typo: corrected at the member, then sent again to this one person only
  const member = await db.member.findFirstOrThrow({ where: { clubId, email: `kurt${stamp}@fehler.invalid` } });
  await db.member.update({ where: { id: member.id }, data: { email: `kurt${stamp}@demo.at` } });
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Erneut senden" }).click();
  await expect(page.getByText("Nachricht an 3 Mitglieder gesendet.")).toBeVisible();
  await expect(page.getByRole("button", { name: /rneut senden/ })).toHaveCount(0);
  await expect(page.getByRole("row", { name: /Kurt Versand/ })).toContainText(`kurt${stamp}@demo.at`);
  await expect(page.getByRole("row", { name: /Kurt Versand/ })).toContainText("im 2. Versuch");

  const after = await db.emailDelivery.findMany({ where: { logId: log.id }, orderBy: { name: "asc" } });
  expect(after.map((d) => [d.name.split(" ")[0], d.status, d.attempts])).toEqual([
    ["Gerda", "SENT", 1],
    ["Hanna", "SENT", 1],
    ["Kurt", "SENT", 2],
  ]);
  const done = await db.emailLog.findUniqueOrThrow({ where: { id: log.id } });
  expect([done.recipients, done.failed]).toEqual([3, 0]);

  // the list on the messages page leads back to the log
  await page.goto(`${CLUB}/nachrichten`);
  await page.getByRole("link", { name: `Probe ${stamp}` }).click();
  await expect(page.getByRole("heading", { name: `Probe ${stamp}` })).toBeVisible();
});

test("Versandprotokoll ist nur im eigenen Verein und nur für Berechtigte sichtbar", async ({ page }) => {
  const log = await db.emailLog.create({ data: { clubId, subject: `Geheim ${stamp}`, body: "x", recipients: 0, total: 0, finishedAt: new Date() } });
  await login(page, CLUB, "kassier@demo.at"); // no right to send mails
  expect((await page.goto(`${CLUB}/nachrichten/versand/${log.id}`))?.status()).toBe(404);
  const other = await db.club.findFirstOrThrow({ where: { slug: { not: slug } } });
  const foreign = await db.emailLog.create({
    data: { clubId: other.id, subject: `Fremd ${stamp}`, body: "x", recipients: 0, total: 0, finishedAt: new Date() },
  });
  try {
    await page.context().clearCookies();
    await login(page, CLUB, "obfrau@demo.at");
    expect((await page.goto(`${CLUB}/nachrichten/versand/${foreign.id}`))?.status()).toBe(404);
    expect((await page.goto(`${CLUB}/nachrichten/versand/${log.id}`))?.status()).toBe(200);
  } finally {
    await db.emailLog.delete({ where: { id: foreign.id } });
  }
});
