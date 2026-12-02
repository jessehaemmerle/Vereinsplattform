import { test } from "@playwright/test";
import { CLUB, ROOT, expect, login } from "./helpers";

// User guide on wiki.<domain>, linked from the landing page and from inside the app.
const BASE = process.env.E2E_BASE_DOMAIN ?? "localhost:3000";
const PROTO = process.env.E2E_PROTOCOL ?? "http";
const WIKI = `${PROTO}://wiki.${BASE}`;

test("Wiki: Startseite, Artikel mit Inhaltsverzeichnis, Suche", async ({ page }) => {
  await page.goto(WIKI);
  await expect(page.getByRole("heading", { level: 1, name: "Anleitungen für alles, was im Verein anfällt." })).toBeVisible();
  await page.getByRole("link", { name: /^Mitglieder importieren/ }).click();
  await expect(page).toHaveURL(`${WIKI}/mitglieder-importieren`);
  await expect(page.getByRole("heading", { level: 1, name: "Mitglieder importieren" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Seite Mitglieder importieren" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Hilfe-Themen" }).getByRole("link", { name: "Mitglieder importieren" })).toHaveAttribute(
    "aria-current",
    "page",
  );

  await page.getByRole("link", { name: "Weiter Mitgliedsbeiträge" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mitgliedsbeiträge" })).toBeVisible();

  await page.getByRole("searchbox", { name: "In der Hilfe suchen" }).first().fill("Stornorechnung");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Treffer zu „Stornorechnung“/)).toBeVisible();
  await page.getByRole("link", { name: "Rechnungen schreiben" }).first().click();
  await expect(page).toHaveURL(`${WIKI}/rechnungen-schreiben`);

  const missing = await page.goto(`${WIKI}/gibt-es-nicht`);
  expect(missing?.status()).toBe(404);
});

test("Landing-Page: Vorschau nimmt Vereinsnamen und Farbe an, Aufgaben wechseln, Hilfe ist verlinkt", async ({ page }) => {
  await page.goto(ROOT);
  await page.getByLabel("Euer Verein").fill("Sportunion Tal");
  await expect(page.getByText("Vorschau: Sportunion Tal unter der Adresse sportunion-tal.")).toBeAttached();
  await page.getByRole("button", { name: "Enzianblau" }).click();
  await expect(page.getByRole("button", { name: "Enzianblau" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("tab", { name: "Rechnungsprüfung" }).click();
  await expect(page.getByRole("tab", { name: "Rechnungsprüfung" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel")).toHaveCount(1);
  await page.getByRole("tab", { name: "Rechnungsprüfung" }).press("ArrowLeft");
  await expect(page.getByRole("tab", { name: "Obfrau und Obmann" })).toHaveAttribute("aria-selected", "true");

  await page.getByRole("banner").getByRole("link", { name: "Hilfe" }).click();
  await expect(page).toHaveURL(`${WIKI}/`);
});

test("In der App führt „Hilfe zu dieser Seite“ zum passenden Artikel", async ({ page }) => {
  await login(page, CLUB, "obfrau@demo.at");
  await page.goto(`${CLUB}/finanzen`);
  const help = page.getByRole("complementary").getByRole("link", { name: "Hilfe zu dieser Seite" });
  await expect(help).toHaveAttribute("href", `${WIKI}/kassabuch`);
  await page.goto(`${CLUB}/rechnungen/beitraege`);
  await expect(page.getByRole("complementary").getByRole("link", { name: "Hilfe zu dieser Seite" })).toHaveAttribute("href", `${WIKI}/beitragsrechnungen`);
});

test("/wiki ist nur auf der Wiki-Adresse erreichbar", async ({ page }) => {
  const res = await page.goto(`${CLUB}/wiki/anmelden`);
  expect(res?.status()).toBe(404);
});
