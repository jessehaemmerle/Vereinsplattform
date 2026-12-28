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
      <div role="tablist" aria-label={label} onKeyDown={onKey} className="border-line flex flex-wrap gap-x-1 border-b">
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
            className={`-mb-px h-11 border-b-2 px-4 text-[15px] font-medium transition-colors ${
              i === active ? "border-loden text-ink" : "text-muted hover:text-ink border-transparent"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t, i) => (
        <div key={t.key} id={`${id}-panel-${i}`} role="tabpanel" aria-labelledby={`${id}-tab-${i}`} hidden={i !== active} className="mt-10">
          {t.panel}
        </div>
      ))}
    </div>
  );
}
