import Link from "next/link";
import { searchWiki } from "@/lib/wiki";
import { WikiSearch } from "@/components/wiki/wiki-chrome";

export const metadata = { title: "Suche", robots: { index: false } };

export default async function WikiSearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").slice(0, 100);
  const results = q ? await searchWiki(q) : [];
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-8">
      <h1 className="text-[32px] font-semibold tracking-[-0.015em]">Suche</h1>
      <div className="mt-6">
        <WikiSearch defaultValue={q} large />
      </div>
      {q && (
        <p className="text-muted mt-6" role="status">
          {results.length === 0 ? `Nichts gefunden zu „${q}“. Versuch es mit einem anderen Wort oder schau in der Themenübersicht.` : `${results.length} Treffer zu „${q}“`}
        </p>
      )}
      <ol className="divide-line mt-4 divide-y">
        {results.map((r) => (
          <li key={r.slug} className="py-5">
            <p className="text-muted text-sm">{r.section}</p>
            <Link href={`/${r.slug}`} className="text-loden text-lg font-medium hover:underline">
              {r.title}
            </Link>
            <p className="text-muted mt-1 leading-relaxed">{r.excerpt}</p>
          </li>
        ))}
      </ol>
      <p className="mt-10">
        <Link href="/" className="text-loden hover:underline">
          Zur Themenübersicht
        </Link>
      </p>
    </div>
  );
}
