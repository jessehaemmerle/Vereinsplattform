/**
 * Regenerates the product screenshots of the landing page from the demo seed:
 *   npm run db:seed && (app running on BASE_DOMAIN=localhost:3000) && npx tsx scripts/landing-screenshots.ts
 * The audit shot ticks off a few bookings first, so seed again afterwards if the demo data should stay untouched.
 */
import { chromium, type Page } from "@playwright/test";
import sharp from "sharp";

const BASE = process.env.E2E_BASE_DOMAIN ?? "localhost:3000";
const OUT = "public/landing";
const YEAR = new Date().getFullYear();

async function login(page: Page, origin: string, email: string) {
  await page.goto(`${origin}/login`);
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort").fill("demo-passwort-123");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

type Shot = {
  slug: string;
  email: string;
  path: string;
  name: string;
  /** phone-sized shot for the member app */
  phone?: boolean;
  /** brings the page into a state worth showing */
  prepare?: (page: Page) => Promise<void>;
};

const MV = "musikverein-gruenbach";
const SHOTS: Shot[] = [
  { slug: MV, email: "obfrau@demo.at", path: "/dashboard", name: "dashboard-musikverein" }, // preview image for shared links
  { slug: MV, email: "obfrau@demo.at", path: "/mitglieder", name: "mitglieder" },
  { slug: MV, email: "obfrau@demo.at", path: "/events", name: "termine" },
  { slug: MV, email: "kassier@demo.at", path: `/finanzen/budget?jahr=${YEAR}`, name: "budget" },
  {
    slug: MV,
    email: "pruefer@demo.at",
    path: `/pruefung/${YEAR}`,
    name: "pruefung",
    prepare: async (page) => {
      for (let i = 0; i < 6; i++) await page.getByTestId("audit-row").nth(i).getByRole("button", { name: "Geprüft" }).click();
      await page.getByTestId("audit-progress").getByText("6 von").waitFor();
    },
  },
  { slug: MV, email: "mitglied@demo.at", path: "/mein-bereich", name: "app-mitglied", phone: true },
];

async function main() {
  const only = process.argv.slice(2);
  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
  for (const shot of SHOTS.filter((s) => !only.length || only.includes(s.name))) {
    const context = await browser.newContext({
      viewport: shot.phone ? { width: 390, height: 800 } : { width: 1280, height: 800 },
      colorScheme: "light",
      deviceScaleFactor: shot.phone ? 2 : 1.5,
      locale: "de-AT",
      timezoneId: "Europe/Vienna",
    });
    const page = await context.newPage();
    const origin = `http://${shot.slug}.${BASE}`;
    await login(page, origin, shot.email);
    await page.goto(origin + shot.path);
    await page.waitForLoadState("networkidle");
    await shot.prepare?.(page);
    const png = await page.screenshot();
    await sharp(png)
      .resize(shot.phone ? 780 : 1600)
      .webp({ quality: 82 })
      .toFile(`${OUT}/${shot.name}.webp`);
    await context.close();
    console.log(`${shot.name}.webp`);
  }
  await browser.close();
}

main();
