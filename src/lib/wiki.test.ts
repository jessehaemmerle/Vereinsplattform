import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { anchorId, loadAllArticles, parseFrontMatter, plainText, renderWiki, searchWiki } from "./wiki";
import { helpSlugFor, WIKI_SLUGS } from "./wiki-nav";

describe("wiki rendering", () => {
  it("builds stable German anchors", () => {
    expect(anchorId("Größe & Übersicht (CSV)")).toBe("groesse-uebersicht-csv");
  });
  it("reads front matter", () => {
    const { meta, body } = parseFrontMatter("---\ntitle: Hallo: Welt\ndescription: Kurz\n---\n\nText");
    expect(meta).toEqual({ title: "Hallo: Welt", description: "Kurz" });
    expect(body.trim()).toBe("Text");
  });
  it("adds heading ids, a table of contents and safe external links", () => {
    const { html, headings } = renderWiki("## Erster Schritt\n\nSiehe [Doku](https://example.com) und [intern](/anmelden).\n\n### Detail");
    expect(headings).toEqual([{ id: "erster-schritt", text: "Erster Schritt" }]);
    expect(html).toContain('<h2 id="erster-schritt">');
    expect(html).toContain('href="https://example.com" target="_blank" rel="noreferrer"');
    expect(html).toContain('<a href="/anmelden">intern</a>');
  });
  it("strips markup for the search", () => {
    expect(plainText("## Titel\n\n**fett** und [Link](/x) ![Bild](/b.webp)")).toBe("Titel fett und Link");
  });
});

describe("wiki content", () => {
  it("has a complete article with title and description for every navigation entry", async () => {
    const articles = await loadAllArticles();
    expect(articles).toHaveLength(WIKI_SLUGS.length);
    for (const a of articles) {
      expect(a.title, a.slug).not.toBe(a.slug);
      expect(a.description.length, a.slug).toBeGreaterThan(20);
      expect(a.html.length, a.slug).toBeGreaterThan(400);
    }
  });
  it("links only to existing articles and images", async () => {
    for (const a of await loadAllArticles()) {
      for (const [, href] of a.html.matchAll(/href="(\/[^"#]*)/g)) {
        expect(WIKI_SLUGS, `${a.slug} → ${href}`).toContain(href.slice(1));
      }
      for (const [, src] of a.html.matchAll(/src="([^"]+)"/g)) {
        expect(existsSync(path.join(process.cwd(), "public", src)), `${a.slug} → ${src}`).toBe(true);
      }
    }
  });
  it("finds articles by words from title and text", async () => {
    const results = await searchWiki("Stornorechnung");
    expect(results[0]?.slug).toBe("rechnungen-schreiben");
    expect(await searchWiki("x")).toEqual([]);
  });
});

describe("help links from the app", () => {
  it("maps app pages to the most specific article", () => {
    expect(helpSlugFor("/mitglieder")).toBe("mitglieder-verwalten");
    expect(helpSlugFor("/mitglieder/import")).toBe("mitglieder-importieren");
    expect(helpSlugFor("/mitglieder/abc123")).toBe("mitglieder-verwalten");
    expect(helpSlugFor("/rechnungen/beitraege")).toBe("beitragsrechnungen");
    expect(helpSlugFor("/passwort-vergessen")).toBe("anmelden");
    expect(helpSlugFor("/admin/lizenzen")).toBeNull();
  });
  it("only points to existing articles", () => {
    for (const p of ["/dashboard", "/finanzen", "/rechnungen", "/events", "/nachrichten", "/dokumente", "/notizen", "/einstellungen", "/mein-bereich", "/sicherheit", "/login"]) {
      expect(WIKI_SLUGS).toContain(helpSlugFor(p));
    }
  });
});
