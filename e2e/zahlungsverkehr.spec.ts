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
    await db.transaction.deleteMany({
      where: { memberId: m.id, OR: [{ feeYear: year }, { category: "Rücklastschrift" }, { category: "Mitgliedsbeitrag", feeYear: null }] },
    });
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
  // nothing is deleted: the income stays (no longer counted as the fee) and a reversal of today takes it back
  const trail = await db.transaction.findMany({ where: { memberId: berger.id, date: { gte: new Date(`${year}-01-01`) } }, orderBy: { createdAt: "asc" } });
  expect(trail.map((t) => [t.type, t.category, Number(t.amount)])).toEqual([
    ["EINNAHME", "Mitgliedsbeitrag", 40],
    ["AUSGABE", "Rücklastschrift", 40],
  ]);
  // a second click books nothing more
  expect(await db.transaction.count({ where: { memberId: berger.id, category: "Rücklastschrift" } })).toBe(1);

  // returned, so Berger can be collected again – as a first collection
  await page.goto(`${CLUB}/finanzen/lastschrift`);
  await expect(page.getByRole("row", { name: /Berger Thomas/ })).toBeVisible();
  await expect(page.getByRole("row", { name: /Bauer Sophie/ })).toHaveCount(0);
});

test("Rücklastschrift eines Einzugs, dessen Beitrag schon anders bezahlt war: Beitrag bleibt bezahlt", async ({ page }) => {
  await reset();
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/finanzen/lastschrift`);
  await page.getByLabel("Mitglieder vorab per E-Mail informieren").uncheck();
  await page.getByRole("button", { name: /Lastschrift erstellen/ }).click();
  await expect(page.getByText(/Lastschrift mit 2 Einzügen/)).toBeVisible();

  // Bauer pays in cash after the file went to the bank
  const bauer = await db.member.findFirstOrThrow({ where: { clubId, lastName: "Bauer" } });
  await db.transaction.create({
    data: {
      clubId,
      memberId: bauer.id,
      type: "EINNAHME",
      category: "Mitgliedsbeitrag",
      amount: 25,
      date: new Date(),
      feeYear: year,
      description: "bar bezahlt",
    },
  });
  await db.member.update({ where: { id: bauer.id }, data: { feePaidYear: year } });

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Als eingezogen verbuchen" }).click();
  await expect(page.getByText(/Verbucht/)).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("row", { name: /Sophie Bauer/ })
    .getByRole("button", { name: "Rücklastschrift" })
    .click();
  await expect(page.getByText(/Rücklastschrift für Sophie Bauer erfasst.*Der Beitrag bleibt bezahlt/)).toBeVisible();

  // the cash payment still settles the fee; the collection and its return cancel each other out
  expect((await db.member.findUniqueOrThrow({ where: { id: bauer.id } })).feePaidYear).toBe(year);
  const trail = await db.transaction.findMany({ where: { memberId: bauer.id, date: { gte: new Date(`${year}-01-01`) } }, orderBy: { createdAt: "asc" } });
  expect(trail.map((t) => [t.type, t.category, Number(t.amount), t.feeYear])).toEqual([
    ["EINNAHME", "Mitgliedsbeitrag", 25, year],
    ["EINNAHME", "Mitgliedsbeitrag", 25, null],
    ["AUSGABE", "Rücklastschrift", 25, null],
  ]);
});

test("Rücklastschrift, deren Buchung inzwischen gelöscht wurde: keine Gegenbuchung, keine andere Zahlung betroffen", async ({ page }) => {
  await reset();
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/finanzen/lastschrift`);
  await page.getByLabel("Mitglieder vorab per E-Mail informieren").uncheck();
  await page.getByRole("button", { name: /Lastschrift erstellen/ }).click();
  await expect(page.getByText(/Lastschrift mit 2 Einzügen/)).toBeVisible();
  const bauer = await db.member.findFirstOrThrow({ where: { clubId, lastName: "Bauer" } });
  const cash = await db.transaction.create({
    data: {
      clubId,
      memberId: bauer.id,
      type: "EINNAHME",
      category: "Mitgliedsbeitrag",
      amount: 25,
      date: new Date(),
      feeYear: year,
      description: "bar bezahlt",
    },
  });
  await db.member.update({ where: { id: bauer.id }, data: { feePaidYear: year } });
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Als eingezogen verbuchen" }).click();
  await expect(page.getByText(/Verbucht/)).toBeVisible();

  // every collection remembers its own booking
  const items = await db.directDebitItem.findMany({ where: { run: { clubId } }, orderBy: { name: "asc" } });
  expect(items.map((i) => [i.name, i.extra, !!i.transactionId])).toEqual([
    ["Sophie Bauer", true, true],
    ["Thomas Berger", false, true],
  ]);
  // the treasurer removes the doubled income by hand, then the bank returns the collection
  await db.transaction.delete({ where: { id: items[0].transactionId! } });
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("row", { name: /Sophie Bauer/ })
    .getByRole("button", { name: "Rücklastschrift" })
    .click();
  await expect(page.getByText(/Rücklastschrift für Sophie Bauer erfasst\. Im Kassabuch gab es zu diesem Einzug keine Buchung mehr/)).toBeVisible();
  expect(await db.transaction.count({ where: { clubId, category: "Rücklastschrift" } })).toBe(0);
  expect((await db.transaction.findUniqueOrThrow({ where: { id: cash.id } })).feeYear).toBe(year);
  expect((await db.member.findUniqueOrThrow({ where: { id: bauer.id } })).feePaidYear).toBe(year);
});

test("Kontoauszug nach einer Rücklastschrift: Einzug und Rückgabe werden nicht noch einmal als Beitrag angeboten", async ({ page }) => {
  await reset();
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/finanzen/lastschrift`);
  await page.getByLabel("Mitglieder vorab per E-Mail informieren").uncheck();
  await page.getByRole("button", { name: /Lastschrift erstellen/ }).click();
  await expect(page.getByText(/Lastschrift mit 2 Einzügen/)).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Als eingezogen verbuchen" }).click();
  await expect(page.getByText(/Verbucht/)).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page
    .getByRole("row", { name: /Thomas Berger/ })
    .getByRole("button", { name: "Rücklastschrift" })
    .click();
  await expect(page.getByText(/Rücklastschrift für Thomas Berger erfasst/)).toBeVisible();

  // the bank lists the collection, its return the day after, and the transfer Berger then makes himself
  const item = await db.directDebitItem.findFirstOrThrow({ where: { run: { clubId }, name: "Thomas Berger" }, include: { run: true } });
  const at = (days: number) => {
    const d = new Date(item.run.collectionDate.getTime() + days * 86_400_000);
    return `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${d.getUTCFullYear()}`;
  };
  const csv = [
    "Buchungsdatum;Partnername;Partner IBAN;Betrag;Währung;Buchungs-Info",
    `${at(0)};Thomas Berger;${item.iban};40,00;EUR;Mitgliedsbeitrag ${year}`,
    `${at(1)};Thomas Berger;${item.iban};-40,00;EUR;Rücklastschrift mangels Deckung`,
    `${at(2)};Thomas Berger;${item.iban};40,00;EUR;Beitrag ${year} jetzt überwiesen`,
  ].join("\n");
  await page.goto(`${CLUB}/finanzen/kontoauszug`);
  await page.getByLabel("Kontoauszug").setInputFiles({ name: "ruecklastschrift.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await page.getByRole("button", { name: "Hochladen und zuordnen" }).click();
  await expect(page.getByText("3 von 3 Zahlungen sind schon zugeordnet.", { exact: false })).toBeVisible();

  const rows = page.getByRole("row", { name: /Thomas Berger/ });
  await expect(rows.nth(0).getByTestId("debit-hint")).toContainText("schon im Kassabuch");
  await expect(rows.nth(0).getByLabel(/^Zuordnung für/)).toHaveValue("ignore");
  await expect(rows.nth(1).getByTestId("debit-hint")).toContainText("Rückgabe aus der Lastschrift");
  await expect(rows.nth(1).getByLabel(/^Zuordnung für/)).toHaveValue("ignore");
  // his own transfer pays the fee that is open again
  await expect(rows.nth(2).getByTestId("debit-hint")).toHaveCount(0);
  await expect(rows.nth(2).getByLabel(/^Zuordnung für/)).toHaveValue(/^fee:/);

  await page.getByRole("button", { name: "Zuordnungen übernehmen" }).click();
  await expect(page.getByText(/1 Beiträge verbucht/)).toBeVisible();
  const berger = await db.member.findFirstOrThrow({ where: { clubId, lastName: "Berger" } });
  expect(berger.feePaidYear).toBe(year);
  // collected, returned, paid: three bookings, the fee counted once
  const trail = await db.transaction.findMany({ where: { memberId: berger.id, date: { gte: new Date(`${year}-01-01`) } }, orderBy: { createdAt: "asc" } });
  expect(trail.map((t) => [t.type, t.category, Number(t.amount), t.feeYear])).toEqual([
    ["EINNAHME", "Mitgliedsbeitrag", 40, null],
    ["AUSGABE", "Rücklastschrift", 40, null],
    ["EINNAHME", "Mitgliedsbeitrag", 40, year],
  ]);
});

test("Kontoauszug in mehreren Dateien: eine noch nicht erfasste Rückgabe bleibt offen, eine spätere Überweisung ist kein Einzug", async ({ page }) => {
  await reset();
  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/finanzen/lastschrift`);
  await page.getByLabel("Mitglieder vorab per E-Mail informieren").uncheck();
  await page.getByRole("button", { name: /Lastschrift erstellen/ }).click();
  await expect(page.getByText(/Lastschrift mit 2 Einzügen/)).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Als eingezogen verbuchen" }).click();
  await expect(page.getByText(/Verbucht/)).toBeVisible();

  const item = await db.directDebitItem.findFirstOrThrow({ where: { run: { clubId }, name: "Thomas Berger" }, include: { run: true } });
  const at = (days: number) => {
    const d = new Date(item.run.collectionDate.getTime() + days * 86_400_000);
    return `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${d.getUTCFullYear()}`;
  };
  const upload = async (name: string, lines: string[]) => {
    const csv = ["Buchungsdatum;Partnername;Partner IBAN;Betrag;Währung;Buchungs-Info", ...lines].join("\n");
    await page.goto(`${CLUB}/finanzen/kontoauszug`);
    await page.getByLabel("Kontoauszug").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
    await page.getByRole("button", { name: "Hochladen und zuordnen" }).click();
  };

  // first file: only the collection. It is in the cash book already and is put aside.
  await upload("erste.csv", [`${at(0)};Thomas Berger;${item.iban};40,00;EUR;Mitgliedsbeitrag ${year}`]);
  const first = page.getByRole("row", { name: /Thomas Berger/ });
  await expect(first.getByTestId("debit-hint")).toContainText("schon im Kassabuch");
  await page.getByRole("button", { name: "Zuordnungen übernehmen" }).click();
  await expect(page.getByText(/1 ignoriert/)).toBeVisible();

  // second file: the bank took the money back (nobody has recorded that yet), then Berger transfers it himself
  await upload("zweite.csv", [
    `${at(1)};Thomas Berger;${item.iban};-40,00;EUR;Rücklastschrift mangels Deckung`,
    `${at(3)};Thomas Berger;${item.iban};40,00;EUR;Beitrag ${year} jetzt überwiesen`,
  ]);
  const rows = page.getByRole("row", { name: /Thomas Berger/ });
  // the return must not be preset to "ignore": the fee would stay paid although the money is gone
  await expect(rows.nth(0).getByTestId("debit-hint")).toContainText("Sieht nach einer Rücklastschrift aus");
  await expect(rows.nth(0).getByLabel(/^Zuordnung für/)).toHaveValue("");
  // the collection has its line from the first file: this one is Berger's own payment
  await expect(rows.nth(1).getByTestId("debit-hint")).toHaveCount(0);
  const lines = await db.bankEntry.findMany({ where: { clubId, debitItemId: item.id }, orderBy: { bookingDate: "asc" } });
  expect(lines.map((l) => l.amountCents)).toEqual([4000, -4000]);
});

test("Kontoauszug: Zahlungen werden erkannt, übernommen und nicht doppelt importiert", async ({ page }) => {
  await reset(); // Berger and Huber owe their fee, whatever the tests before did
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
