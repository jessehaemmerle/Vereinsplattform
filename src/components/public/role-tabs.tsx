"use client";

import { useId, useState, type KeyboardEvent, type ReactNode } from "react";

export type RoleTab = { key: string; label: string; panel: ReactNode };

/**
 * "What does it do for me?" by function in the club. Tabs with arrow-key navigation; all panels are
 * rendered on the server and stay in the document (hidden), so the content is there without JavaScript's help.
 */
export function RoleTabs({ tabs, label }: { tabs: RoleTab[]; label: string }) {
  const [active, setActive] = useState(0);
  const id = useId();

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (active + step + tabs.length) % tabs.length;
    setActive(next);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        onKeyDown={onKey}
        className="border-line bg-surface mx-auto flex w-fit max-w-full flex-wrap justify-center gap-1 rounded-2xl border p-1.5 sm:rounded-full"
      >
        {tabs.map((t, i) => (
          <button
            key={t.key}
            id={`${id}-tab-${i}`}
            type="button"
            role="tab"
            aria-selected={i === active}
            aria-controls={`${id}-panel-${i}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            className={`h-10 rounded-full px-5 text-[15px] font-medium transition-colors ${
              i === active ? "bg-paper text-ink shadow-sm ring-1 ring-black/5" : "text-muted hover:text-ink"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div key={t.key} id={`${id}-panel-${i}`} role="tabpanel" aria-labelledby={`${id}-tab-${i}`} hidden={i !== active} className="mt-12">
          {t.panel}
        </div>
      ))}
    </div>
  );
}
