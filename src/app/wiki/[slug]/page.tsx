import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { loadAllArticles, loadArticle } from "@/lib/wiki";
import { WIKI_SLUGS } from "@/lib/wiki-nav";
import { WikiNav, WikiSearch } from "@/components/wiki/wiki-chrome";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const article = await loadArticle((await params).slug);
  return article ? { title: article.title, description: article.description } : {};
}

export default async function WikiArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = await loadArticle(slug);
  if (!article) notFound();
  const all = await loadAllArticles();
  const titles = Object.fromEntries(all.map((a) => [a.slug, a.title]));
  const i = WIKI_SLUGS.indexOf(slug);
  const prev = i > 0 ? all[i - 1] : null;
  const next = i < all.length - 1 ? all[i + 1] : null;

  return (
    <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-8 lg:grid-cols-[230px_minmax(0,1fr)] xl:grid-cols-[230px_minmax(0,1fr)_200px]">
      <aside className="lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto">
        <div className="mb-6 sm:hidden">
          <WikiSearch />
        </div>
        <details className="lg:hidden">
          <summary className="border-line bg-surface cursor-pointer rounded-md border px-3 py-2 font-medium">Alle Themen</summary>
          <div className="mt-4">
            <WikiNav current={slug} titles={titles} />
          </div>
        </details>
        <div className="hidden lg:block">
          <WikiNav current={slug} titles={titles} />
        </div>
      </aside>

      <article className="min-w-0">
        <p className="text-muted text-sm">
          <Link href="/" className="hover:text-ink">
            Hilfe
          </Link>{" "}
          / {article.section}
        </p>
        <h1 className="mt-2 text-[34px] leading-tight font-semibold tracking-[-0.02em] sm:text-[40px]">{article.title}</h1>
        {article.description && <p className="text-muted mt-3 max-w-2xl text-lg leading-relaxed">{article.description}</p>}
        <div className="wiki-prose mt-8 max-w-[72ch]" dangerouslySetInnerHTML={{ __html: article.html }} />

        <nav aria-label="Weitere Artikel" className="border-line mt-14 grid gap-4 border-t pt-6 sm:grid-cols-2">
          {prev ? (
            <Link href={`/${prev.slug}`} className="border-line hover:border-loden rounded-md border p-4">
              <span className="text-muted block text-sm">Zurück</span>
              <span className="font-medium">{prev.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={`/${next.slug}`} className="border-line hover:border-loden rounded-md border p-4 sm:text-right">
              <span className="text-muted block text-sm">Weiter</span>
              <span className="font-medium">{next.title}</span>
            </Link>
          )}
        </nav>
      </article>

      {article.headings.length > 1 && (
        <aside className="hidden xl:block">
          <nav aria-label="Auf dieser Seite" className="sticky top-24 text-sm">
            <p className="mb-2 font-semibold">Auf dieser Seite</p>
            <ul className="space-y-1.5">
              {article.headings.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`} className="text-muted hover:text-ink">
                    {h.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
      )}
    </div>
  );
}
