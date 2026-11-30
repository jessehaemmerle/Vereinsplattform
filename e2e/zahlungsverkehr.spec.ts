import { test } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { CLUB, browserFetch, expect, login } from "./helpers";

// SEPA direct debit, bank statement import, online mandate and reminder settings. Requires the demo seed.
const db = new PrismaClient();
const slug = "musikverein-gruenbach";
const year = new Date().getFullYear();
let clubId = "";

/** Bauer and Berger have mandates and open fees in the seed; put them back to that state. */
async function reset() {
  const club = await db.club.findUniqueOrThrow({ where: { slug } });
  clubId = club.id;
  await db.directDebitRun.deleteMany({ where: { clubId } });
  await db.bankImport.deleteMany({ where: { clubId } });
  await db.bankEntry.deleteMany({ where: { clubId } });
  await db.invoice.deleteMany({ where: { issuerClubId: clubId, feeYear: { not: null } } });
  const members = await db.member.findMany({ where: { clubId, lastName: { in: ["Bauer", "Berger", "Huber"] } } });
  for (const m of members) {
    await db.transaction.deleteMany({ where: { memberId: m.id, feeYear: year } });
    await db.member.update({ where: { id: m.id }, data: { feePaidYear: null } });
  }
  await db.member.updateMany({
    where: { clubId, email: "mitglied@demo.at" },
    data: { sepaIban: null, sepaMandateRef: null, sepaMandateDate: null, sepaMandateOnline: false },
  });
  await db.club.update({ where: { id: clubId }, data: { reminderAfterDays: null, reminderMax: 2, feeYear: null } });
}

test.beforeAll(reset);
test.afterAll(async () => {
  await reset();
  await db.$disconnect();
});

test("Lastschrift: Datei erstellen, herunterladen, verbuchen, Rücklastschrift", async ({ page }) => {
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/finanzen`);
  await page.getByRole("link", { name: "Lastschrift" }).click();
  await expect(page.getByRole("heading", { name: `Lastschrift ${year}` })).toBeVisible();
  await expect(page.getByRole("row", { name: /Bauer Sophie/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Berger Thomas/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Gruber Anna/ })).toHaveCount(0); // already paid

  await page.getByLabel("Mitglieder vorab per E-Mail informieren").uncheck();
  await page.getByRole("button", { name: /Lastschrift erstellen \(€\s65,00\)/ }).click();
  await expect(page.getByText(/Lastschrift mit 2 Einzügen/)).toBeVisible();
  await expect(page.getByRole("row", { name: /Sophie Bauer.*Erstlastschrift/ })).toBeVisible();

  const run = await db.directDebitRun.findFirstOrThrow({ where: { clubId } });
  const xml = await browserFetch(page, `/api/finanzen/lastschrift/${run.id}`);
  expect(xml.status).toBe(200);
  expect(xml.text).toContain("pain.008.001.08");
  expect(xml.text).toContain(`<MsgId>${run.msgId}</MsgId>`);
  expect(xml.text).toContain("<CtrlSum>65.00</CtrlSum>");
  expect(xml.text).toContain("<Id>AT14ZZZ00000123456</Id>");

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Als eingezogen verbuchen" }).click();
  await expect(page.getByText(/Verbucht: Die Beiträge gelten als bezahlt/)).toBeVisible();
  const berger = await db.member.findFirstOrThrow({ where: { clubId, lastName: "Berger" } });
  expect(berger.feePaidYear).toBe(year);
  expect(await db.transaction.count({ where: { memberId: berger.id, feeYear: year } })).toBe(1);

  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("row", { name: /Thomas Berger/ })
    .getByRole("button", { name: "Rücklastschrift" })
    .click();
  await expect(page.getByText(/Rücklastschrift für Thomas Berger erfasst/)).toBeVisible();
  expect((await db.member.findUniqueOrThrow({ where: { id: berger.id } })).feePaidYear).toBeNull();
  expect(await db.transaction.count({ where: { memberId: berger.id, feeYear: year } })).toBe(0);

  // returned, so Berger can be collected again – as a first collection
  await page.goto(`${CLUB}/finanzen/lastschrift`);
  await expect(page.getByRole("row", { name: /Berger Thomas/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Bauer Sophie/ })).toHaveCount(0);
});

test("Kontoauszug: Zahlungen werden erkannt, übernommen und nicht doppelt importiert", async ({ page }) => {
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/finanzen/kontoauszug`);
  const day = `${String(new Date().getDate()).padStart(2, "0")}.${String(new Date().getMonth() + 1).padStart(2, "0")}.${year}`;
  const csv = [
    "Buchungsdatum;Partnername;Partner IBAN;Betrag;Währung;Buchungs-Info",
    `${day};Thomas Berger;;40,00;EUR;Mitgliedsbeitrag ${year}`,
    `${day};Maria Huber;;40,00;EUR;Beitrag`,
    `${day};Musikhaus Linz;;-89,90;EUR;Noten Weihnachtskonzert`,
  ].join("\n");
  const file = { name: "umsaetze.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") };
  await page.getByLabel("Kontoauszug").setInputFiles(file);
  await page.getByRole("button", { name: "Hochladen und zuordnen" }).click();
  await expect(page.getByText("2 von 3 Zahlungen sind schon zugeordnet.", { exact: false })).toBeVisible();

  const expense = page.getByRole("row", { name: /Musikhaus Linz/ });
  await page.getByLabel(/Zuordnung für Musikhaus Linz/).selectOption("booking");
  await expense.getByLabel("Kategorie").fill("Noten");
  await page.getByRole("button", { name: "Zuordnungen übernehmen" }).click();
  await expect(page.getByText("2 Beiträge verbucht, 1 Buchungen übernommen.")).toBeVisible();
  expect((await db.member.findFirstOrThrow({ where: { clubId, lastName: "Huber" } })).feePaidYear).toBe(year);
  expect(await db.transaction.count({ where: { clubId, category: "Noten", description: { contains: "Musikhaus Linz" } } })).toBe(1);

  await page.goto(`${CLUB}/finanzen/kontoauszug`);
  await page.getByLabel("Kontoauszug").setInputFiles(file);
  await page.getByRole("button", { name: "Hochladen und zuordnen" }).click();
  await expect(page.getByText(/0 neue Zeilen, 3 schon früher importiert/)).toBeVisible();
  await db.transaction.deleteMany({ where: { clubId, category: "Noten", description: { contains: "Musikhaus Linz" } } });
});

test("Mitglied erteilt das Lastschrift-Mandat online", async ({ page }) => {
  await login(page, CLUB, "mitglied@demo.at");
  await page.goto(`${CLUB}/mein-bereich`);
  const panel = page.locator("section", { hasText: "Beitrag per Lastschrift" });
  await panel.getByLabel("IBAN").fill("AT61 1904 3002 3457 3202");
  await panel.getByLabel("Ich erteile dieses SEPA-Lastschrift-Mandat").check();
  await panel.getByRole("button", { name: "Mandat erteilen" }).click();
  await expect(panel.getByText("IBAN ungültig – bitte Tippfehler prüfen")).toBeVisible();
  await panel.getByLabel("IBAN").fill("AT61 1904 3002 3457 3201");
  await panel.getByRole("button", { name: "Mandat erteilen" }).click();
  await expect(page.getByTestId("mandate-active")).toContainText("AT61 1904 3002 3457 3201");
  const member = await db.member.findFirstOrThrow({ where: { clubId, email: "mitglied@demo.at" } });
  expect(member.sepaMandateOnline).toBe(true);
  expect(member.sepaMandateRef).toMatch(/^MITGL-/);
});

test("Automatische Zahlungserinnerungen einschalten", async ({ page }) => {
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/rechnungen/einstellungen`);
  await page.getByLabel("Erinnern").selectOption("14");
  await page.getByLabel("Höchstens (Erinnerungen je Rechnung)").fill("3");
  await page.getByLabel("Gläubiger-ID (SEPA, optional)").fill("AT15ZZZ00000123456");
  await page.getByRole("button", { name: "Einstellungen speichern" }).click();
  await expect(page.getByText(/Gläubiger-ID ungültig/)).toBeVisible();
  await page.getByLabel("Gläubiger-ID (SEPA, optional)").fill("AT14ZZZ00000123456");
  await page.getByRole("button", { name: "Einstellungen speichern" }).click();
  await expect(page.getByText(/Rechnungseinstellungen gespeichert/)).toBeVisible();
  const club = await db.club.findUniqueOrThrow({ where: { id: clubId } });
  expect([club.reminderAfterDays, club.reminderMax]).toEqual([14, 3]);
});
