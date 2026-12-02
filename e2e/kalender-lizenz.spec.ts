import { test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CLUB, OTHER_CLUB, browserFetch, expect, login } from "./helpers";

// Personal calendar links and the member limit of the license. Requires the demo seed.
const db = new PrismaClient();
const slug = "musikverein-gruenbach";
const stamp = Date.now();
let clubId = "";

test.beforeAll(async () => {
  clubId = (await db.club.findUniqueOrThrow({ where: { slug } })).id;
});
test.afterAll(async () => {
  await db.event.deleteMany({ where: { clubId, title: { contains: String(stamp) } } });
  await db.member.deleteMany({ where: { clubId, lastName: { contains: String(stamp) } } });
  await db.$disconnect();
});

test("Persönlicher Kalender-Link: nur eigene Gruppen, endet mit dem Austritt", async ({ page }) => {
  // Lena Wagner is in "Jugend"; Michael Hofer leads "Blech"
  const lena = await db.member.findFirstOrThrow({ where: { clubId, email: "mitglied@demo.at" } });
  const blech = await db.group.findFirstOrThrow({ where: { clubId, members: { none: { memberId: lena.id } } } });
  const soon = new Date(Date.now() + 20 * 86_400_000);
  await db.event.create({ data: { clubId, title: `Registerprobe ${stamp}`, startsAt: soon, groupId: blech.id } });
  await db.event.create({ data: { clubId, title: `Vorstandsklausur ${stamp}`, startsAt: soon, public: false } });

  await login(page, CLUB, "mitglied@demo.at");
  await page.goto(`${CLUB}/mein-bereich`);
  const href = await page.getByRole("link", { name: "Im Kalender abonnieren" }).getAttribute("href");
  let path = new URL(href!.replace(/^webcal:/, "http:")).pathname;
  expect(path).toBe(`/api/kalender/${lena.calendarToken}.ics`);
  const club = await db.club.findUniqueOrThrow({ where: { id: clubId } });
  expect(lena.calendarToken).not.toBe(club.calendarToken);

  const own = await browserFetch(page, path);
  expect(own.status).toBe(200);
  expect(own.type).toContain("text/calendar");
  expect(own.text).toContain("SUMMARY:Jugendprobe");
  expect(own.text).not.toContain(`Registerprobe ${stamp}`);
  expect(own.text).not.toContain(`Vorstandsklausur ${stamp}`);

  // the board's link carries every released event, whatever the group
  const all = await browserFetch(page, `/api/kalender/${club.calendarToken}.ics`);
  expect(all.text).toContain(`Registerprobe ${stamp}`);
  expect(all.text).not.toContain(`Vorstandsklausur ${stamp}`);

  // a personal link is no key to another club
  await page.goto(`${OTHER_CLUB}/login`);
  expect((await browserFetch(page, path)).status).toBe(404);

  // passed on by mistake? The member makes a new one, the old one is dead
  await page.goto(`${CLUB}/mein-bereich`);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Neuen Link erstellen" }).click();
  await expect(page.getByText("Neuer Kalender-Link erstellt. Der alte funktioniert nicht mehr.")).toBeVisible();
  expect((await browserFetch(page, `${path}?old`)).status).toBe(404);
  const renewed = await db.member.findUniqueOrThrow({ where: { id: lena.id } });
  expect(renewed.calendarToken).not.toBe(lena.calendarToken);
  path = `/api/kalender/${renewed.calendarToken}.ics`;
  expect((await browserFetch(page, path)).status).toBe(200);

  // leaving the club ends the link, without the board having to renew anything
  await db.member.update({ where: { id: lena.id }, data: { status: "AUSGETRETEN" } });
  try {
    // (the feed may be cached for 15 minutes, so ask past the browser cache)
    expect((await browserFetch(page, `${path}?left`)).status).toBe(404);
    expect((await browserFetch(page, `/api/kalender/${club.calendarToken}.ics?left`)).status).toBe(200);
  } finally {
    await db.member.update({ where: { id: lena.id }, data: { status: lena.status } });
  }
  expect((await browserFetch(page, `${path}?back`)).status).toBe(200);
});

test("Lizenzgrenze zählt Ausgetretene nicht mit, eine Rückkehr braucht wieder einen Platz", async ({ page }) => {
  const licenses = await db.license.findMany({ where: { clubId } });
  const counted = await db.member.count({ where: { clubId, status: { not: "AUSGETRETEN" } } });
  const former = await db.member.create({
    data: { clubId, firstName: "Frieda", lastName: `Früher ${stamp}`, email: `frueher${stamp}@demo.at`, status: "AUSGETRETEN" },
  });
  // exactly full, and one former member on top
  await db.license.updateMany({ where: { clubId }, data: { maxMembers: counted } });
  try {
    await login(page, CLUB, "obfrau@demo.at");
    await page.goto(`${CLUB}/mitglieder/neu`);
    await page.getByLabel("Vorname").fill("Nora");
    await page.getByLabel("Nachname").fill(`Neu ${stamp}`);
    await page.getByLabel("E-Mail").fill(`neu${stamp}@demo.at`);
    await page.getByRole("button", { name: "Mitglied anlegen" }).click();
    await expect(page.getByText(`Die Lizenz erlaubt höchstens ${counted} Mitglieder (aktuell ${counted}).`)).toBeVisible();

    // the former member can still be edited while she stays "ausgetreten" ...
    await page.goto(`${CLUB}/mitglieder/${former.id}/bearbeiten`);
    await page.getByLabel("Telefon").fill("0664 1234567");
    await page.getByRole("button", { name: "Änderungen speichern" }).click();
    await expect(page.getByText("Änderungen gespeichert")).toBeVisible();

    // ... but coming back takes a place
    await page.goto(`${CLUB}/mitglieder/${former.id}/bearbeiten`);
    await page.getByLabel("Status").selectOption("AKTIV");
    await page.getByRole("button", { name: "Änderungen speichern" }).click();
    await expect(page.getByText(/Die Lizenz erlaubt höchstens/)).toBeVisible();
    expect((await db.member.findUniqueOrThrow({ where: { id: former.id } })).status).toBe("AUSGETRETEN");

    // one place more: now she fits
    await db.license.updateMany({ where: { clubId }, data: { maxMembers: counted + 1 } });
    await page.getByRole("button", { name: "Änderungen speichern" }).click();
    await expect(page.getByText("Änderungen gespeichert")).toBeVisible();
    expect((await db.member.findUniqueOrThrow({ where: { id: former.id } })).status).toBe("AKTIV");
  } finally {
    for (const l of licenses) await db.license.update({ where: { id: l.id }, data: { maxMembers: l.maxMembers } });
  }
});
