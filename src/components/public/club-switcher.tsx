"use client";

import { useEffect, useRef, useState } from "react";

export type SwitcherClub = { slug: string; name: string; color: string; src: string; alt: string };

/**
 * Hero of the landing page: one platform, two clubs. The address bar and the screenshot switch together;
 * it turns over once by itself after a moment (not with reduced motion), after that only on click.
 */
export function ClubSwitcher({ clubs, domain }: { clubs: SwitcherClub[]; domain: string }) {
  const [active, setActive] = useState(0);
  const touched = useRef(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setTimeout(() => {
      if (!touched.current) setActive(1);
    }, 3200);
    return () => window.clearTimeout(t);
  }, []);

  const club = clubs[active];
  return (
    <div>
      <figure className="border-line overflow-hidden rounded-lg border bg-white shadow-[0_30px_70px_-30px_rgba(24,33,28,0.5)]">
        <div className="border-line flex items-center gap-3 border-b bg-[#f1f3f0] px-3 py-2">
          <span className="flex gap-1.5" aria-hidden>
            <i className="size-2.5 rounded-full bg-[#d9ddd8]" />
            <i className="size-2.5 rounded-full bg-[#d9ddd8]" />
            <i className="size-2.5 rounded-full bg-[#d9ddd8]" />
          </span>
          <span className="flex min-w-0 items-center gap-2 rounded bg-white px-2.5 py-1 text-[13px] text-[#5d6a62]" aria-live="polite">
            <span className="size-2 shrink-0 rounded-full transition-colors duration-500" style={{ background: club.color }} aria-hidden />
            <span className="truncate">
              <strong key={club.slug} className="animate-[addr_500ms_ease-out] font-semibold text-[#18211c]">
                {club.slug}
              </strong>
              .{domain}
            </span>
          </span>
        </div>
        <div className="relative aspect-[16/10]">
          {clubs.map((c, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP, served as static file
            <img
              key={c.slug}
              src={c.src}
              alt={c.alt}
              width={1600}
              height={1000}
              loading={i === 0 ? "eager" : "lazy"}
              fetchPriority={i === 0 ? "high" : undefined}
              aria-hidden={i !== active}
              className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-500 motion-reduce:transition-none ${i === active ? "opacity-100" : "opacity-0"}`}
            />
          ))}
        </div>
      </figure>
      <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Verein zum Vergleich wählen">
        {clubs.map((c, i) => (
          <button
            key={c.slug}
            type="button"
            aria-pressed={i === active}
            onClick={() => {
              touched.current = true;
              setActive(i);
            }}
            className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors ${i === active ? "border-ink bg-surface text-ink" : "border-line text-muted hover:text-ink"}`}
          >
            <span className="size-3 rounded-full" style={{ background: c.color }} aria-hidden />
            {c.name}
          </button>
        ))}
        <span className="text-muted ml-1 text-sm">Eine Plattform, jeder Verein in seinen Farben.</span>
      </div>
    </div>
  );
}
