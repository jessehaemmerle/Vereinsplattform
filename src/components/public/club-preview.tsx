"use client";

import { useId, useState } from "react";
import { CalendarDays, Check, FileText, Gauge, Landmark, Receipt, Users } from "lucide-react";
import { slugify } from "@/lib/format";

/** Typical club colours, shown as pennants. The first one is the default. */
const COLORS = [
  { value: "#7a1f2b", label: "Weinrot" },
  { value: "#1d4f9e", label: "Enzianblau" },
  { value: "#2e5a44", label: "Lodengrün" },
  { value: "#b3261e", label: "Feuerwehrrot" },
  { value: "#5b3a8c", label: "Violett" },
  { value: "#2b3036", label: "Anthrazit" },
];

const PENNANT = "polygon(0 0, 100% 0, 100% 68%, 50% 100%, 0 68%)";

function initials(name: string) {
  const words = name
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !/^(der|die|das|des|und|von|für)$/i.test(w));
  return ((words[0]?.[0] ?? name.trim()[0] ?? "V") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

const NAV = [
  [Gauge, "Übersicht"],
  [Users, "Mitglieder"],
  [Landmark, "Finanzen"],
  [Receipt, "Rechnungen"],
  [CalendarDays, "Termine"],
  [FileText, "Dokumente"],
] as const;

/**
 * Hero of the landing page: visitors type their club's name and pick its colour, and a miniature of the
 * platform takes on both – the product's promise ("your address, your colours") shown instead of told.
 * The miniature is markup, not a screenshot, so it stays sharp and can change colour. Sizes are in cqw
 * (container width), which keeps it a true miniature at every screen size.
 */
export function ClubPreview({ domain }: { domain: string }) {
  const [name, setName] = useState("Musikverein Grünbach");
  const [color, setColor] = useState(COLORS[0].value);
  const nameId = useId();
  const shown = name.trim() || "Euer Verein";
  const slug = slugify(shown) || "euer-verein";

  return (
    <div>
      <p className="sr-only" aria-live="polite">
        Vorschau: {shown} unter der Adresse {slug}.{domain}
      </p>
      <div
        aria-hidden
        className="@container overflow-hidden rounded-xl bg-white text-[#18211c] shadow-[0_40px_80px_-30px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
        style={{ "--c": color, "--c-dark": `color-mix(in srgb, ${color} 72%, #000)` } as React.CSSProperties}
      >
        <div className="flex items-center gap-[1.6cqw] border-b border-[#dbe1da] bg-[#f1f3f0] px-[2cqw] py-[1.4cqw]">
          <span className="flex gap-[0.9cqw]">
            {[0, 1, 2].map((i) => (
              <i key={i} className="size-[1.6cqw] rounded-full bg-[#d3d8d2]" />
            ))}
          </span>
          <span className="flex min-w-0 items-center gap-[1.2cqw] rounded bg-white px-[1.6cqw] py-[0.6cqw] text-[2.1cqw] text-[#5d6a62]">
            <span className="size-[1.3cqw] shrink-0 rounded-full bg-[var(--c)] transition-colors duration-300" />
            <span className="truncate">
              <strong className="font-semibold text-[#18211c]">{slug}</strong>.{domain}
            </span>
          </span>
        </div>
        <div className="grid grid-cols-[27%_1fr]">
          <div className="bg-[var(--c-dark)] px-[2cqw] py-[2.6cqw] text-white transition-colors duration-300">
            <div className="flex items-center gap-[1.4cqw]">
              <span className="flex size-[5cqw] shrink-0 items-center justify-center rounded bg-white text-[2cqw] font-bold text-[var(--c-dark)]">
                {initials(shown)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-[2.1cqw] leading-tight font-semibold">{shown}</span>
                <span className="block text-[1.5cqw] opacity-60">Vereins-Admin</span>
              </span>
            </div>
            <ul className="mt-[3.2cqw] space-y-[0.5cqw] text-[1.9cqw]">
              {NAV.map(([Icon, label], i) => (
                <li
                  key={label}
                  className={`flex items-center gap-[1.3cqw] rounded px-[1.2cqw] py-[0.9cqw] ${i === 0 ? "bg-white/15 font-medium" : "opacity-75"}`}
                >
                  <Icon className="size-[2.2cqw]" />
                  {label}
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-[#f4f6f2] px-[3cqw] py-[3cqw]">
            <p className="text-[3.2cqw] leading-none font-semibold tracking-tight">Servus, Maria</p>
            <p className="mt-[0.8cqw] truncate text-[1.7cqw] text-[#5d6a62]">{shown}</p>
            <div className="mt-[2.4cqw] rounded-[1.2cqw] bg-[var(--c)] px-[2.8cqw] py-[2.4cqw] text-white transition-colors duration-300">
              <p className="text-[1.6cqw] opacity-80">Kassastand</p>
              <p className="mt-[0.4cqw] text-[5.6cqw] leading-none font-semibold tracking-tight">€ 4.825,10</p>
              <p className="mt-[1.6cqw] flex gap-[3cqw] text-[1.6cqw]">
                <span>
                  <span className="opacity-75">Einnahmen </span>
                  <strong>€ 5.049,50</strong>
                </span>
                <span>
                  <span className="opacity-75">Ausgaben </span>
                  <strong>€ 1.054,40</strong>
                </span>
              </p>
            </div>
            <div className="mt-[2cqw] grid grid-cols-3 gap-[1.6cqw] text-[1.6cqw]">
              <div className="rounded-[1cqw] border border-[#dbe1da] bg-white p-[1.6cqw]">
                <p className="font-semibold">Mitglieder</p>
                <p className="mt-[0.8cqw] text-[3cqw] leading-none font-semibold">148</p>
                <p className="mt-[1cqw] rounded bg-[#f6ecd4] px-[0.8cqw] py-[0.4cqw] text-[1.4cqw] text-[#7a5a14]">3 Beiträge offen</p>
              </div>
              <div className="rounded-[1cqw] border border-[#dbe1da] bg-white p-[1.6cqw]">
                <p className="font-semibold">Nächste Termine</p>
                <p className="mt-[0.9cqw] font-medium">Gesamtprobe</p>
                <p className="text-[#5d6a62]">Fr., 20:00</p>
                <p className="mt-[0.7cqw] font-medium">Frühschoppen</p>
                <p className="text-[#5d6a62]">So., 10:00</p>
              </div>
              <div className="rounded-[1cqw] border border-[#dbe1da] bg-white p-[1.6cqw]">
                <p className="font-semibold">Helferdienste</p>
                <p className="mt-[0.9cqw] flex justify-between">
                  Ausschank <span className="text-[#5d6a62]">2/3</span>
                </p>
                <p className="mt-[0.5cqw] flex justify-between">
                  Kassa <span className="text-[#5d6a62]">2/2</span>
                </p>
                <p className="mt-[0.5cqw] flex justify-between">
                  Abbau <span className="text-[#5d6a62]">1/4</span>
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div>
          <label htmlFor={nameId} className="text-rail-ink/80 block text-sm">
            Probiert es aus: Wie heißt euer Verein?
          </label>
          <input
            id={nameId}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            autoComplete="off"
            className="mt-1.5 h-11 w-full rounded-md border border-white/25 bg-white/10 px-3 text-white placeholder:text-white/50 focus:border-white focus:outline-none"
            placeholder="z. B. Sportunion Tal"
          />
        </div>
        <fieldset>
          <legend className="text-rail-ink/80 text-sm">Und eure Vereinsfarbe?</legend>
          <div className="mt-1.5 flex items-start gap-2">
            {COLORS.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-label={c.label}
                aria-pressed={color === c.value}
                title={c.label}
                onClick={() => setColor(c.value)}
                className="group rounded-sm pb-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {/* the light rim keeps dark colours visible on the dark hero */}
                <span
                  className="block bg-white/55 p-[1.5px] transition-transform duration-150 group-hover:-translate-y-0.5 group-aria-pressed:-translate-y-1 group-aria-pressed:bg-white"
                  style={{ clipPath: PENNANT }}
                >
                  <span className="flex h-11 w-8 items-start justify-center pt-2" style={{ background: c.value, clipPath: PENNANT }}>
                    {color === c.value && <Check className="size-4 text-white" strokeWidth={3} />}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
