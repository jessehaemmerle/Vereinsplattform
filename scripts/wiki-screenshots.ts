/**
 * Regenerates the screenshots of the user guide (public/hilfe-bilder) from the demo seed:
 *   npm run db:seed && (app running on BASE_DOMAIN=localhost:3000) && npx tsx scripts/wiki-screenshots.ts
 * rechnung-pdf.webp is a rendered invoice PDF (pdftoppm) and is not produced here.
 */
import { chromium, type Page } from "@playwright/test";
import sharp from "sharp";

const BASE = process.env.E2E_BASE_DOMAIN ?? "localhost:3000";
const OUT = "public/hilfe-bilder";
const CLUB = `http://musikverein-gruenbach.${BASE}`;

async function login(page: Page, email: string) {
  await page.goto(`${CLUB}/login`);
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill("demo-passwort-123");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function save(page: Page, name: string, opts: { fullPage?: boolean; clipHeight?: number } = {}) {
  await page.waitForLoadState("networkidle");
  const png = await page.screenshot({ fullPage: opts.fullPage, clip: opts.clipHeight ? { x: 0, y: 0, width: 1280, height: opts.clipHeight } : undefined });
  await sharp(png).resize(1600).webp({ quality: 80 }).toFile(`${OUT}/${name}.webp`);
}

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light", deviceScaleFactor: 1.5, locale: "de-AT", timezoneId: "Europe/Vienna" });
  const page = await context.newPage();

  await page.goto(`${CLUB}/login`);
  await save(page, "anmelden");

  await login(page, "obfrau@demo.at");
  const pages: [string, string][] = [
    ["/dashboard", "uebersicht"],
    ["/mitglieder", "mitglieder"],
    ["/mitglieder/import", "import"],
    ["/finanzen", "kassabuch"],
    ["/rechnungen/beitraege", "beitragsrechnungen"],
    ["/events", "termine"],
    ["/nachrichten", "nachrichten"],
    ["/einstellungen", "einstellungen"],
    ["/sicherheit", "sicherheit"],
  ];
  for (const [path, name] of pages) {
    await page.goto(CLUB + path);
    await save(page, name);
  }

  // appearance panel of the settings page
  await page.goto(`${CLUB}/einstellungen`);
  const panel = page.locator("section", { has: page.getByRole("heading", { name: "Erscheinungsbild", exact: true }) }).first();
  await sharp(await panel.screenshot()).resize(1600).webp({ quality: 80 }).toFile(`${OUT}/erscheinungsbild.webp`);

  // member detail: first member of the list
  await page.goto(`${CLUB}/mitglieder`);
  await page.locator("tbody tr a").first().click();
  await save(page, "mitglied");

  // invoice editor with a contact and two items (not saved)
  await page.goto(`${CLUB}/rechnungen/neu`);
  await page.getByLabel("Aus Adressbuch übernehmen").selectOption({ index: 1 });
  await page.getByLabel("Beschreibung Position 1").fill("Musikalische Umrahmung Gemeindefest");
  await page.getByLabel("Preis Position 1").fill("450");
  await page.getByRole("button", { name: "Position hinzufügen" }).click();
  await page.getByLabel("Beschreibung Position 2").fill("Fahrtkosten");
  await page.getByLabel("Menge Position 2").fill("2,5");
  await page.getByLabel("Preis Position 2").fill("12,40");
  await page.getByLabel("Leistungsdatum / -zeitraum").fill("15.06.2026");
  await save(page, "rechnung-bearbeiten", { fullPage: true });

  // member's own area
  const member = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light", deviceScaleFactor: 1.5, locale: "de-AT", timezoneId: "Europe/Vienna" });
  const mp = await member.newPage();
  await mp.goto(`${CLUB}/login`);
  await mp.getByLabel("E-Mail").fill("mitglied@demo.at");
  await mp.getByLabel("Passwort").fill("demo-passwort-123");
  await mp.getByRole("button", { name: "Anmelden" }).click();
  await mp.waitForURL((u) => !u.pathname.startsWith("/login"));
  await mp.goto(`${CLUB}/mein-bereich`);
  await save(mp, "mein-bereich");

  await browser.close();
}

main();
