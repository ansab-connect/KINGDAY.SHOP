"use client";

import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));

export type Paper = { id: string; label: string; page: string; margin: string; zoom: number };

/** A4 layout, printed full size on A4 or scaled to fit A5. */
export const INVOICE_PAPERS: Paper[] = [
  { id: "A4", label: "A4", page: "A4 portrait", margin: "12mm", zoom: 1 },
  { id: "A5", label: "A5", page: "A5 portrait", margin: "8mm", zoom: 0.71 },
];
/** 100 × 150 mm courier label, or the same label enlarged to fill A5 / A4. */
export const LABEL_PAPERS: Paper[] = [
  { id: "label", label: "Label 100 × 150 mm", page: "100mm 150mm", margin: "0", zoom: 1 },
  { id: "A5", label: "A5", page: "A5 portrait", margin: "0", zoom: 1.4 },
  { id: "A4", label: "A4", page: "A4 portrait", margin: "0", zoom: 1.98 },
];

/**
 * Paper picker for print pages: sets the printed page size and scales every element marked
 * `data-paper` to fit it. Screen-only control; the choice is remembered on this device.
 */
export function PaperSize({ papers = INVOICE_PAPERS, name = "invoice" }: { papers?: Paper[]; name?: string }) {
  const key = `paper:${name}`;
  const id = useSyncExternalStore(subscribe, () => localStorage.getItem(key) ?? papers[0].id, () => papers[0].id);
  const p = papers.find((x) => x.id === id) ?? papers[0];
  return (
    <>
      <style>{`@page { size: ${p.page}; margin: ${p.margin}; } [data-paper] { zoom: ${p.zoom}; } @media print { html, body { background: #fff; } }`}</style>
      <label className="no-print inline-flex items-center gap-2 text-sm font-semibold text-neutral-700 print:hidden">
        Paper
        <select
          className="h-9 rounded-lg border border-neutral-300 bg-white px-2 text-sm"
          value={p.id}
          onChange={(e) => {
            localStorage.setItem(key, e.target.value);
            listeners.forEach((f) => f());
          }}
         
        >
          {papers.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
        </select>
      </label>
    </>
  );
}
