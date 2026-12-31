"use client";

import { useEffect, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f));

/** fit: when printing, scale the document so it fills the page width and stays on one page. */
export type Paper = { id: string; label: string; page: string; margin: string; zoom: number; fit?: { wMm: number; hMm: number; marginMm: number } };

/** Invoices: A4 layout scaled to fit A5, A4 or A3 (always on one page). */
export const INVOICE_PAPERS: Paper[] = [
  { id: "A4", label: "A4", page: "A4 portrait", margin: "10mm", zoom: 1, fit: { wMm: 210, hMm: 297, marginMm: 10 } },
  { id: "A5", label: "A5", page: "A5 portrait", margin: "6mm", zoom: 0.71, fit: { wMm: 148, hMm: 210, marginMm: 6 } },
  { id: "A3", label: "A3", page: "A3 portrait", margin: "14mm", zoom: 1, fit: { wMm: 297, hMm: 420, marginMm: 14 } },
];

const PX_PER_MM = 96 / 25.4;
/** Design width of an invoice (A4). */
const DOC_MM = 210;
/** Design width of the courier label. */
const LABEL_MM = 100;

/** Scale each [data-paper] document to fill the page width without running past one page. */
function fitForPrint(fit: NonNullable<Paper["fit"]>) {
  const availW = (fit.wMm - 2 * fit.marginMm) * PX_PER_MM;
  // A little under the page height, so the browser never pushes a last line to page 2.
  const availH = (fit.hMm - 2 * fit.marginMm) * PX_PER_MM * 0.97;
  document.querySelectorAll<HTMLElement>("[data-paper]").forEach((el) => {
    el.style.setProperty("zoom", "1", "important");
    const w = el.scrollWidth || DOC_MM * PX_PER_MM;
    const h = el.scrollHeight || 1;
    el.style.setProperty("zoom", String(Math.max(0.3, Math.min(availW / w, availH / h))), "important");
  });
}
/**
 * On screen (phones too) the document keeps its real paper layout and is shrunk to the screen
 * width, so the Rate / Amount columns are never cut off. Pure CSS (one rule per 8 px of screen
 * width), so it can't fail when scripts run late or the bill loads after the page.
 */
function screenZoomCss(docMm: number) {
  const docPx = docMm * PX_PER_MM;
  const gutter = 32; // page padding, 16 px each side
  let css = "";
  for (let w = Math.ceil((docPx + gutter) / 8) * 8; w >= 280; w -= 8) {
    css += `@media screen and (max-width: ${w + 7.9}px) { [data-paper] { zoom: ${Math.min(1, (w - gutter) / docPx).toFixed(3)}; } } `;
  }
  return css;
}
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
  const fit = p.fit;
  useEffect(() => {
    const before = () => (fit ? fitForPrint(fit) : undefined);
    // Back to the screen size set in CSS.
    const after = () => document.querySelectorAll<HTMLElement>("[data-paper]").forEach((el) => el.style.removeProperty("zoom"));
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, [fit]);
  // Print size without JavaScript too (phones often skip "beforeprint"): fixed A4 design width,
  // scaled to the chosen paper's printable width; labels use their paper zoom.
  const printZoom = fit ? (fit.wMm - 2 * fit.marginMm) / DOC_MM : p.zoom;
  return (
    <>
      <style>{`@page { size: ${p.page}; margin: ${p.margin}; } ${fit ? `[data-paper] { width: ${DOC_MM}mm !important; max-width: none !important; }` : ""} ${screenZoomCss(fit ? DOC_MM : LABEL_MM)} [data-paper], [data-paper] * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } @media print { html, body { background: #fff; } [data-paper] { margin: 0 !important; box-shadow: none !important; min-height: 0 !important; zoom: ${printZoom} !important; } }`}</style>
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
