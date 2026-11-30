import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";
import { Marked, type Tokens } from "marked";
import { WIKI_SECTIONS, WIKI_SLUGS } from "@/lib/wiki-nav";

export type WikiArticle = {
  slug: string;
  title: string;
  description: string;
  section: string;
  html: string;
  headings: { id: string; text: string }[];
  plain: string;
};

const DIR = path.join(process.cwd(), "content", "wiki");

/** "Mitglieder importieren (CSV)" → "mitglieder-importieren-csv" – stable anchors for the table of contents. */
export function anchorId(text: string) {
  return text
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/<[^>]+>/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Minimal front matter: "key: value" lines between --- markers. */
export function parseFrontMatter(source: string) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  const meta: Record<string, string> = {};
  if (!match) return { meta, body: source };
  for (const line of match[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return { meta, body: source.slice(match[0].length) };
}

/** Markdown → HTML. Content comes from the repository (trusted); links leaving the guide open in a new tab. */
export function renderWiki(body: string) {
  const headings: { id: string; text: string }[] = [];
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading(this: { parser: { parseInline(t: Tokens.Generic[]): string } }, token: Tokens.Heading) {
        const inner = this.parser.parseInline(token.tokens);
        const id = anchorId(token.text);
        if (token.depth === 2) headings.push({ id, text: token.text.replace(/[*_`]/g, "") });
        return `<h${token.depth} id="${id}"><a href="#${id}" class="wiki-anchor" aria-hidden="true" tabindex="-1">#</a>${inner}</h${token.depth}>\n`;
      },
      link(this: { parser: { parseInline(t: Tokens.Generic[]): string } }, token: Tokens.Link) {
        const inner = this.parser.parseInline(token.tokens);
        const external = /^https?:\/\//.test(token.href);
        const title = token.title ? ` title="${token.title}"` : "";
        return `<a href="${token.href}"${title}${external ? ' target="_blank" rel="noreferrer"' : ""}>${inner}</a>`;
      },
      image(token: Tokens.Image) {
        const caption = token.title ? `<figcaption>${token.title}</figcaption>` : "";
        return `<figure><img src="${token.href}" alt="${token.text}" loading="lazy" width="1600" height="1000" />${caption}</figure>`;
      },
    },
  });
  const html = marked.parse(body, { async: false });
  return { html, headings };
}

/** Plain text for the search: markup removed, whitespace collapsed. */
export function plainText(body: string) {
  return body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#>*_`|]/g, " ")
    .replace(/-{3,}/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const loadArticle = cache(async (slug: string): Promise<WikiArticle | null> => {
  if (!WIKI_SLUGS.includes(slug)) return null;
  const source = await readFile(path.join(DIR, `${slug}.md`), "utf8");
  const { meta, body } = parseFrontMatter(source);
  const { html, headings } = renderWiki(body);
  const section = WIKI_SECTIONS.find((s) => s.slugs.includes(slug))!.title;
  return { slug, title: meta.title ?? slug, description: meta.description ?? "", section, html, headings, plain: plainText(body) };
});

export const loadAllArticles = cache(async () => Promise.all(WIKI_SLUGS.map(async (slug) => (await loadArticle(slug))!)));

/** Simple ranked full-text search: title hits weigh most, then description, then body. */
export async function searchWiki(query: string) {
  const terms = query
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 1)
    .slice(0, 8);
  if (!terms.length) return [];
  const articles = await loadAllArticles();
  return articles
    .map((a) => {
      const title = a.title.toLowerCase();
      const desc = a.description.toLowerCase();
      const body = a.plain.toLowerCase();
      let score = 0;
      for (const t of terms) {
        if (!title.includes(t) && !desc.includes(t) && !body.includes(t)) return null; // every term must appear
        score += (title.includes(t) ? 10 : 0) + (desc.includes(t) ? 4 : 0) + Math.min(body.split(t).length - 1, 5);
      }
      const at = body.indexOf(terms[0]);
      let start = Math.max(0, at - 70);
      if (start > 0) start = a.plain.indexOf(" ", start) + 1; // begin at a word
      const excerpt = at < 0 ? a.description : `${start > 0 ? "…" : ""}${a.plain.slice(start, start + 200).trim()}…`;
      return { slug: a.slug, title: a.title, section: a.section, excerpt, score };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .sort((a, b) => b.score - a.score);
}
