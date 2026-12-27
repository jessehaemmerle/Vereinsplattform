import { test } from "@playwright/test";
import { testDb } from "./db";
import { CLUB, expect, login } from "./helpers";

// Fee year: it never changes by itself. The board closes it by starting the next one, can take that back,
// and is reminded once the calendar year has moved on. Requires the demo seed.
const db = testDb();
const year = new Date().getFullYear();
const slug = "musikverein-gruenbach";
const stamp = Date.now();
const viennaToday = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Vienna" }).format(new Date());
const de = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

const reset = () => db.club.update({ where: { slug }, data: { feeYear: year, feeYearStartedAt: null, feeYearReminded: null } });
test.beforeEach(reset);
test.afterAll(async () => {
  await reset();
  await db.$disconnect();
});

test("Beitragsjahr abschließen beginnt das nächste und lässt sich zurücknehmen", async ({ page }) => {
  const club = await db.club.findUniqueOrThrow({ where: { slug } });
  const paidBefore = await db.member.count({ where: { clubId: club.id, status: { not: "AUSGETRETEN" }, fee: { gt: 0 }, feePaidYear: year } });
  expect(paidBefore).toBeGreaterThan(0);
  const bookings = await db.transaction.count({ where: { clubId: club.id } });

  await login(page, CLUB, "kassier@demo.at");
  await page.goto(`${CLUB}/mitglieder`);
  const panel = page.getByRole("region", { name: `Beitragsjahr ${year}` });
  await expect(panel.getByTestId("fee-year-summary")).toContainText(`${paidBefore} von`);
  // nothing to take back: this year was not started in this sitting
  await expect(panel.getByRole("button", { name: /Zurück zu/ })).toHaveCount(0);

  page.once("dialog", (d) => d.accept());
  await panel.getByRole("button", { name: `${year} abschließen, ${year + 1} beginnen` }).click();
  await expect(page.getByText(`Beitragsjahr ${year + 1} begonnen.`)).toBeVisible();
  const next = page.getByRole("region", { name: `Beitragsjahr ${year + 1}` });
  await expect(next.getByTestId("fee-year-summary")).toContainText("0 von");
  await expect(page.getByRole("table").getByText("bezahlt", { exact: true })).toHaveCount(0);
  // only one year ahead of the calendar
  await expect(next.getByRole("button", { name: /abschließen/ })).toHaveCount(0);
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
  const after = await db.club.findUniqueOrThrow({ where: { slug } });
  expect([after.feeYear, after.feeYearStartedAt]).toEqual([year, null]);
});

test("Nach dem Jahreswechsel läuft das alte Beitragsjahr weiter, bis es abgeschlossen wird", async ({ page }) => {
  // as if New Year had passed: the calendar says this year, the club is still in the one before
  const club = await db.club.update({ where: { slug }, data: { feeYear: year - 1, feeYearStartedAt: null } });
  const member = await db.member.create({
    data: { clubId: club.id, firstName: "Nora", lastName: `Nachzahlung ${stamp}`, email: `nora${stamp}@demo.at`, fee: 30 },
  });
  try {
    await login(page, CLUB, "kassier@demo.at");
    await page.goto(`${CLUB}/mitglieder?q=${stamp}`);
    const old = page.getByRole("region", { name: `Beitragsjahr ${year - 1}` });
    await expect(old.getByTestId("fee-year-behind")).toContainText(`Das Kalenderjahr ist schon ${year}.`);
    await expect(page.getByText(`Beitragsstatus bezieht sich auf ${year - 1}.`)).toBeVisible();

    // from 15 January on the board is reminded; before that the old year simply keeps running
    const overdue = viennaToday >= `${year}-01-15`;
    await expect(old.getByTestId("fee-year-behind")).toContainText(overdue ? "schließe das Beitragsjahr ab" : "läuft weiter, bis du es abschließt");
    await page.goto(`${CLUB}/dashboard`);
    await expect(page.getByRole("link", { name: new RegExp(`Beitragsjahr ${year - 1} abschließen`) })).toHaveCount(overdue ? 1 : 0);

    // a payment that still comes in counts for the old fee year, with today's date in the cash book
    await page.goto(`${CLUB}/mitglieder?q=${stamp}`);
    await page
      .getByRole("row", { name: /Nora Nachzahlung|Nachzahlung .* Nora/ })
      .getByRole("button", { name: "Zahlung buchen" })
      .click();
    await expect(page.getByText(`Beitrag ${year - 1} verbucht.`)).toBeVisible();
    const booking = await db.transaction.findFirstOrThrow({ where: { memberId: member.id } });
    expect([booking.feeYear, booking.date.toISOString().slice(0, 10)]).toEqual([year - 1, viennaToday]);

    // closing the year: the fee is open again for the new one, the payment of the old one stays
    page.once("dialog", (d) => d.accept());
    await old.getByRole("button", { name: `${year - 1} abschließen, ${year} beginnen` }).click();
    await expect(page.getByText(`Beitragsjahr ${year} begonnen.`)).toBeVisible();
    await expect(page.getByTestId("fee-year-behind")).toHaveCount(0);
    await expect(page.getByRole("row", { name: /Nachzahlung/ }).getByText("offen", { exact: true })).toBeVisible();
    expect(await db.transaction.count({ where: { memberId: member.id, feeYear: year - 1 } })).toBe(1);
    await page.goto(`${CLUB}/dashboard`);
    await expect(page.getByRole("link", { name: /Beitragsjahr .* abschließen/ })).toHaveCount(0);
  } finally {
    await db.transaction.deleteMany({ where: { memberId: member.id } });
    await db.member.delete({ where: { id: member.id } });
  }
});

test("Buchungsdatum beim Beitrag: am Mitglied und in der Liste wählbar, nicht in der Zukunft", async ({ page }) => {
  const club = await db.club.findUniqueOrThrow({ where: { slug } });
  // three days ago, but not before 1 January: last year may be closed by the auditors
  const earlier = [new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10), `${viennaToday.slice(0, 4)}-01-01`].sort().at(-1)!;
  const dated = earlier === viennaToday ? "" : ` mit Datum ${de(earlier)}`;
  const members = await Promise.all(
    ["Dora", "Emil"].map((firstName) =>
      db.member.create({ data: { clubId: club.id, firstName, lastName: `Datum ${stamp}`, email: `${firstName.toLowerCase()}${stamp}@demo.at`, fee: 25 } }),
    ),
  );
  const [dora, emil] = members;
  const bookedOn = async (memberId: string) => (await db.transaction.findFirstOrThrow({ where: { memberId, feeYear: year } })).date.toISOString().slice(0, 10);
  try {
    await login(page, CLUB, "kassier@demo.at");

    // on the member's page: the date sits next to the button, today is suggested
    await page.goto(`${CLUB}/mitglieder/${dora.id}`);
    await expect(page.getByLabel("Buchungsdatum")).toHaveValue(viennaToday);
    await page.getByLabel("Buchungsdatum").fill(earlier);
    await page.getByRole("button", { name: "Als bezahlt buchen" }).click();
    await expect(page.getByText(`Beitrag ${year}${dated} verbucht.`)).toBeVisible();
    await expect(page.getByTestId("fee-paid-on")).toHaveText(`Gebucht mit Datum ${de(earlier)}`);
    expect(await bookedOn(dora.id)).toBe(earlier);

    // a date in the future is refused, whatever the browser lets through
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Zahlung zurücknehmen" }).click();
    await expect(page.getByText(/wieder auf offen gesetzt/)).toBeVisible();
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    await page.getByLabel("Buchungsdatum").evaluate((el: HTMLInputElement, value) => {
      el.removeAttribute("max");
      el.value = value;
    }, tomorrow);
    await page.getByRole("button", { name: "Als bezahlt buchen" }).click();
    await expect(page.getByText("Das Buchungsdatum liegt in der Zukunft.")).toBeVisible();
    // a mistyped year is caught as well
    await page.getByLabel("Buchungsdatum").evaluate(
      (el: HTMLInputElement, value) => {
        el.removeAttribute("min");
        el.value = value;
      },
      `${year - 2}-06-01`,
    );
    await page.getByRole("button", { name: "Als bezahlt buchen" }).click();
    await expect(page.getByText(`Das Buchungsdatum liegt zu weit zurück: für den Beitrag ${year} frühestens der 01.01.${year - 1}.`)).toBeVisible();
    expect(await db.transaction.count({ where: { memberId: dora.id } })).toBe(0);

    // in the list: one date above the table for every payment booked from there
    await page.goto(`${CLUB}/mitglieder?q=${stamp}`);
    const field = page.getByLabel("Buchungsdatum für „Zahlung buchen“");
    await expect(field).toHaveValue(viennaToday);
    if (earlier !== viennaToday) {
      await field.fill(earlier);
      await expect(page).toHaveURL(new RegExp(`datum=${earlier}`));
      await expect(page.getByText("Nicht heute: jede Zahlung, die du jetzt buchst, bekommt dieses Datum.")).toBeVisible();
    }
    const label = earlier === viennaToday ? "Zahlung buchen" : `Zahlung buchen (${de(earlier)})`;
    await page.getByRole("row", { name: /Dora/ }).getByRole("button", { name: label }).click();
    await expect(page.getByText(`Beitrag ${year}${dated} verbucht.`)).toBeVisible();
    await expect(page.getByRole("row", { name: /Dora/ }).getByText("bezahlt", { exact: true })).toBeVisible();
    // the date and the search are still set for the next member
    await expect(page.getByLabel("Buchungsdatum für „Zahlung buchen“")).toHaveValue(earlier);
    await page.getByRole("row", { name: /Emil/ }).getByRole("button", { name: label }).click();
    // the message of the first booking may still be on screen: wait for this row itself
    await expect(page.getByRole("row", { name: /Emil/ }).getByText("bezahlt", { exact: true })).toBeVisible();
    expect([await bookedOn(dora.id), await bookedOn(emil.id)]).toEqual([earlier, earlier]);
    // the cash book has them on that day
    const cash = await db.transaction.findMany({ where: { memberId: { in: [dora.id, emil.id] } } });
    expect(cash.map((t) => [t.type, t.category, Number(t.amount)])).toEqual([
      ["EINNAHME", "Mitgliedsbeitrag", 25],
      ["EINNAHME", "Mitgliedsbeitrag", 25],
    ]);
  } finally {
    await db.transaction.deleteMany({ where: { memberId: { in: members.map((m) => m.id) } } });
    await db.member.deleteMany({ where: { id: { in: members.map((m) => m.id) } } });
  }
});

test("ein Mitglied kann das Beitragsjahr nicht abschließen", async ({ page }) => {
  await login(page, CLUB, "mitglied@demo.at");
  await page.goto(`${CLUB}/mitglieder`);
  await expect(page.getByRole("button", { name: /abschließen/ })).toHaveCount(0);
});
