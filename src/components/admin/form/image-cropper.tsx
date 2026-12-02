"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";

const RATIOS: { label: string; value: number | null }[] = [
  { label: "Original", value: null },
  { label: "Square 1:1", value: 1 },
  { label: "4:3", value: 4 / 3 },
  { label: "16:9", value: 16 / 9 },
  { label: "Portrait 3:4", value: 3 / 4 },
];

/**
 * Simple crop dialog: pick a shape, zoom and move the picture, then "Use this crop".
 * Returns a new JPEG/WebP file; the caller uploads it (the old picture stays until saved).
 */
export function ImageCropper({ src, defaultRatio = null, onCancel, onDone }: { src: string; defaultRatio?: number | null; onCancel: () => void; onDone: (file: File) => Promise<void> | void }) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ratio, setRatio] = useState<number | null>(defaultRatio);
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(50);
  const [y, setY] = useState(50);
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => setImg(i);
    i.onerror = () => setError("Couldn't open this picture for cropping.");
    i.src = src;
  }, [src]);

  /** Crop box in source pixels for the current settings. */
  function box(i: HTMLImageElement) {
    const r = ratio ?? i.naturalWidth / i.naturalHeight;
    let w = i.naturalWidth;
    let h = w / r;
    if (h > i.naturalHeight) {
      h = i.naturalHeight;
      w = h * r;
    }
    w /= zoom;
    h /= zoom;
    const sx = ((i.naturalWidth - w) * x) / 100;
    const sy = ((i.naturalHeight - h) * y) / 100;
    return { sx, sy, w, h };
  }

  useEffect(() => {
    const c = canvasRef.current;
    if (!img || !c) return;
    const { sx, sy, w, h } = box(img);
    const max = 420;
    const scale = Math.min(max / w, max / h);
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    c.getContext("2d")?.drawImage(img, sx, sy, w, h, 0, 0, c.width, c.height);
  });

  async function apply() {
    if (!img) return;
    setBusy(true);
    try {
      const { sx, sy, w, h } = box(img);
      const scale = Math.min(1, 2000 / Math.max(w, h));
      const out = document.createElement("canvas");
      out.width = Math.round(w * scale);
      out.height = Math.round(h * scale);
      out.getContext("2d")?.drawImage(img, sx, sy, w, h, 0, 0, out.width, out.height);
      const blob = await new Promise<Blob | null>((res) => out.toBlob(res, "image/jpeg", 0.9));
      if (!blob) throw new Error("Couldn't crop this picture.");
      await onDone(new File([blob], "crop.jpg", { type: "image/jpeg" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't crop this picture.");
    } finally {
      setBusy(false);
    }
  }

  const slider = (label: string, value: number, set: (n: number) => void, min: number, max: number, step: number) => (
    <label className="flex items-center gap-3 text-sm">
      <span className="w-20 shrink-0 text-muted-foreground">{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} className="w-full accent-[#4B0082]" />
    </label>
  );

  return (
    <div role="dialog" aria-modal="true" aria-label="Crop picture" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
      <div className="max-h-[95vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-heading text-lg font-semibold text-deep">Crop picture</h2>
          <button type="button" onClick={onCancel} aria-label="Close" className="rounded-lg p-1.5 hover:bg-muted"><X className="size-5" /></button>
        </div>
        {error ? <p className="mb-3 text-sm text-danger">{error}</p> : null}
        <div className="grid min-h-48 place-items-center rounded-xl bg-muted/60 p-2">
          {img ? <canvas ref={canvasRef} className="max-h-[420px] max-w-full rounded-lg" /> : <Loader2 className="size-6 animate-spin text-muted-foreground" />}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {RATIOS.map((r) => (
            <button key={r.label} type="button" onClick={() => setRatio(r.value)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${ratio === r.value ? "border-royal bg-royal text-white" : "text-deep hover:bg-muted"}`}>
              {r.label}
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-col gap-2">
          {slider("Zoom", zoom, setZoom, 1, 4, 0.05)}
          {slider("Left/right", x, setX, 0, 100, 1)}
          {slider("Up/down", y, setY, 0, 100, 1)}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="h-10 rounded-lg border px-4 text-sm font-medium">Cancel</button>
          <button type="button" disabled={!img || busy} onClick={apply} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-4 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? <Loader2 className="size-4 animate-spin" /> : null} Use this crop
          </button>
        </div>
      </div>
    </div>
  );
}
