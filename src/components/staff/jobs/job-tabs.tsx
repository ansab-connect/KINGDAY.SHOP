"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

export type JobTab = { key: string; label: React.ReactNode; content: React.ReactNode };

/** One section at a time (tabs) instead of one long scrolling page. Opens on the tab for the current step. */
export function JobTabs({ tabs, initial }: { tabs: JobTab[]; initial: string }) {
  const [active, setActive] = useState(tabs.some((t) => t.key === initial) ? initial : tabs[0]?.key);
  const i = tabs.findIndex((t) => t.key === active);
  const tab = tabs[i];
  return (
    <div className="flex flex-col gap-3">
      <div role="tablist" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {tabs.map((t, n) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={t.key === active}
            onClick={() => setActive(t.key)}
            className={cn("inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold", t.key === active ? "border-royal bg-royal text-white" : "bg-white text-deep hover:bg-muted")}
          >
            <span className={cn("grid size-5 place-items-center rounded-full text-[11px]", t.key === active ? "bg-white/20" : "bg-muted")}>{n + 1}</span>
            {t.label}
          </button>
        ))}
      </div>
      {tab ? <div role="tabpanel">{tab.content}</div> : null}
      <div className="flex justify-between gap-2">
        {i > 0 ? (
          <button type="button" onClick={() => setActive(tabs[i - 1].key)} className="h-11 rounded-xl border bg-white px-4 text-sm font-semibold text-deep hover:bg-muted">← {tabs[i - 1].label}</button>
        ) : <span />}
        {i < tabs.length - 1 ? (
          <button type="button" onClick={() => setActive(tabs[i + 1].key)} className="h-11 rounded-xl bg-royal px-4 text-sm font-semibold text-white hover:bg-royal-800">{tabs[i + 1].label} →</button>
        ) : null}
      </div>
    </div>
  );
}
