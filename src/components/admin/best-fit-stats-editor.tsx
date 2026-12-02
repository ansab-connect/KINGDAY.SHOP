"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { saveBestFitStatsAction } from "@/features/best-fit/site-actions";
import { AUTO_SOURCES, isAutoKey, type Stats, type StatItem } from "@/features/best-fit/site-config";

const input = "h-9 w-full rounded-lg border bg-white px-2.5 text-sm";

/** BEST FIT → Website Statistics: add, edit, order, show / hide. Saved to the database, never hard-coded. */
export function BestFitStatsEditor({ initial, counts }: { initial: Stats; counts: Record<string, number> }) {
  const [s, setS] = useState(initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (i: number, patch: Partial<StatItem>) => setS({ ...s, items: s.items.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= s.items.length) return;
    const items = [...s.items];
    [items[i], items[j]] = [items[j], items[i]];
    setS({ ...s, items });
  };

  return (
    <div className="flex flex-col gap-4">
      <label className="flex max-w-md flex-col gap-1 text-sm">
        <span className="font-medium text-deep">Note shown under demo figures</span>
        <input value={s.note} maxLength={80} onChange={(e) => setS({ ...s, note: e.target.value })} className={input} />
        <span className="text-xs text-muted-foreground">Shown on the website whenever a visible statistic is marked “Demo”, so sample numbers are never presented as verified results.</span>
      </label>

      <div className="flex flex-col gap-3">
        {s.items.map((it, i) => {
          const auto = it.source === "auto";
          return (
            <div key={i} className={`grid gap-3 rounded-xl border p-3 sm:grid-cols-[1fr_1fr_7rem_5rem] lg:grid-cols-[1.2fr_1fr_8rem_5rem_9rem_auto] ${it.enabled ? "bg-white" : "bg-muted/40"}`}>
              <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Label</span><input value={it.label} maxLength={40} onChange={(e) => set(i, { label: e.target.value })} className={input} /></label>
              <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Key</span><input value={it.key} maxLength={40} onChange={(e) => set(i, { key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_") })} className={`${input} font-mono`} /></label>
              <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Value</span><input type="number" min={0} value={it.value} disabled={auto} onChange={(e) => set(i, { value: Number(e.target.value) })} className={input} />{auto ? <span className="text-xs text-muted-foreground">Live: {counts[it.key] ?? "—"}</span> : null}</label>
              <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">After</span><input value={it.suffix} maxLength={4} placeholder="+ or %" onChange={(e) => set(i, { suffix: e.target.value })} className={input} /></label>
              <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Value from</span>
                <select value={it.source} onChange={(e) => set(i, { source: e.target.value as StatItem["source"], demo: e.target.value === "auto" ? false : it.demo })} className={input}>
                  <option value="manual">Typed in</option>
                  <option value="auto" disabled={!isAutoKey(it.key)}>Counted automatically</option>
                </select>
                {isAutoKey(it.key) ? <span className="text-xs text-muted-foreground">Auto: {AUTO_SOURCES[it.key]}</span> : null}
              </label>
              <div className="flex flex-wrap items-end gap-3 text-sm">
                <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={it.enabled} onChange={(e) => set(i, { enabled: e.target.checked })} /> Show</label>
                <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={it.demo} disabled={auto} onChange={(e) => set(i, { demo: e.target.checked })} /> Demo</label>
                <button type="button" aria-label="Move up" onClick={() => move(i, -1)} className="grid size-8 place-items-center rounded-lg border"><ArrowUp className="size-4" /></button>
                <button type="button" aria-label="Move down" onClick={() => move(i, 1)} className="grid size-8 place-items-center rounded-lg border"><ArrowDown className="size-4" /></button>
                <button type="button" aria-label="Remove" onClick={() => confirm(`Remove “${it.label}”?`) && setS({ ...s, items: s.items.filter((_, n) => n !== i) })} className="grid size-8 place-items-center rounded-lg border text-danger"><Trash2 className="size-4" /></button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={s.items.length >= 12} onClick={() => setS({ ...s, items: [...s.items, { key: `stat_${s.items.length + 1}`, label: "New statistic", value: 0, suffix: "", source: "manual", demo: true, enabled: false }] })} className="inline-flex h-10 items-center gap-2 rounded-lg border bg-white px-4 text-sm font-semibold text-royal disabled:opacity-50"><Plus className="size-4" /> Add statistic</button>
        <button type="button" disabled={pending} onClick={() => start(async () => { const r = await saveBestFitStatsAction(s); setMsg(r.ok ? { ok: true, text: "Saved. The BEST FIT website shows the new figures." } : { ok: false, text: r.error ?? "Couldn't save." }); })} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-4 text-sm font-semibold text-white disabled:opacity-60">
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save statistics
        </button>
        <a href="/best-fit" target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-royal">View BEST FIT website</a>
        {msg ? <p role="status" className={msg.ok ? "text-sm text-success" : "text-sm text-danger"}>{msg.text}</p> : null}
      </div>
    </div>
  );
}
