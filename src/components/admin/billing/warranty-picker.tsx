"use client";

import { useState } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

const DURATIONS = ["", "3 months", "5 months", "6 months", "1 year", "18 months", "2 years", "3 years"];
const DEFAULT_PARTS = ["Battery", "Motor"];

/** "6 months – Battery, Motor" ↔ duration + parts. Empty = no warranty (not printed on the bill). */
export function warrantyText(duration: string, parts: string[]) {
  return duration ? `${duration}${parts.length ? ` – ${parts.join(", ")}` : ""}` : "";
}
function parse(v: string) {
  const [d, p] = v.split(" – ");
  return { duration: DURATIONS.includes(d ?? "") ? d! : "", parts: p ? p.split(", ").filter(Boolean) : [] };
}

/** Per bill line: Warranty button → duration dropdown + what is covered (Battery, Motor, own). */
export function WarrantyPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(Boolean(value));
  const [extra, setExtra] = useState<string[]>([]);
  const [add, setAdd] = useState("");
  const { duration, parts } = parse(value);
  const options = [...DEFAULT_PARTS, ...extra, ...parts.filter((p) => !DEFAULT_PARTS.includes(p) && !extra.includes(p))];
  const set = (d: string, p: string[]) => onChange(warrantyText(d, p));

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium text-royal hover:bg-royal-50">
        <ShieldCheck aria-hidden className="size-3.5" /> Warranty
      </button>
    );
  return (
    <div className="flex w-full flex-wrap items-center gap-2 rounded-lg bg-royal-50/60 p-2 text-xs">
      <ShieldCheck aria-hidden className="size-4 text-royal" />
      <select aria-label="Warranty period" value={duration} onChange={(e) => set(e.target.value, e.target.value ? (parts.length ? parts : ["Battery"]) : [])} className="h-8 rounded-lg border bg-white px-2">
        {DURATIONS.map((d) => <option key={d} value={d}>{d || "No warranty"}</option>)}
      </select>
      {duration ? (
        <>
          <span className="text-muted-foreground">covers</span>
          {options.map((p) => {
            const on = parts.includes(p);
            return (
              <button key={p} type="button" aria-pressed={on} onClick={() => set(duration, on ? parts.filter((x) => x !== p) : [...parts, p])} className={cn("rounded-full border px-2.5 py-1 font-medium", on ? "border-royal bg-royal text-white" : "bg-white text-deep")}>
                {p}
              </button>
            );
          })}
          <span className="inline-flex items-center gap-1">
            <input value={add} onChange={(e) => setAdd(e.target.value.slice(0, 30))} placeholder="Add part" aria-label="Add part" className="h-8 w-24 rounded-lg border bg-white px-2" />
            <button type="button" aria-label="Add part" disabled={!add.trim()} onClick={() => { const p = add.trim(); setExtra((x) => [...x, p]); set(duration, [...parts, p]); setAdd(""); }} className="grid size-8 place-items-center rounded-lg border bg-white disabled:opacity-40">
              <Plus aria-hidden className="size-3.5" />
            </button>
          </span>
        </>
      ) : null}
    </div>
  );
}
