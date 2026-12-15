"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";

const OUT = 1600; // square output size (px), same as the store's product image size

/**
 * Fits a product photo into the store's square frame: zoom in/out and drag to arrange,
 * empty space is filled white. Returns a square JPEG; "Keep original" skips the fitting.
 */
export function SquareFitter({
  file,
  index,
  count,
  onUse,
  onKeep,
  onCancel,
}: {
  file: File;
  index: number;
  count: number;
  onUse: (f: File) => void;
  onKeep: () => void;
  onCancel: () => void;
}) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState(1); // 1 = whole photo fits inside the square
  const [pos, setPos] = useState({ x: 0, y: 0 }); // offset of the photo centre, in output px
  const [bg, setBg] = useState("#ffffff");
  const [busy, setBusy] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const i = new Image();
    i.onload = () => {
      setImg(i);
      setZoom(1);
      setPos({ x: 0, y: 0 });
    };
    i.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function draw(c: HTMLCanvasElement, size: number) {
    const ctx = c.getContext("2d");
    if (!ctx || !img) return;
    c.width = size;
    c.height = size;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
    const k = size / OUT;
    const fit = Math.min(OUT / img.naturalWidth, OUT / img.naturalHeight) * zoom;
    const w = img.naturalWidth * fit * k;
    const h = img.naturalHeight * fit * k;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, (size - w) / 2 + pos.x * k, (size - h) / 2 + pos.y * k, w, h);
  }

  useEffect(() => {
    if (canvasRef.current) draw(canvasRef.current, 480);
  });

  async function use() {
    setBusy(true);
    const out = document.createElement("canvas");
    draw(out, OUT);
    const blob = await new Promise<Blob | null>((res) => out.toBlob(res, "image/jpeg", 0.9));
    setBusy(false);
    if (blob) onUse(new File([blob], file.name.replace(/\.[^.]+$/, "") + "-square.jpg", { type: "image/jpeg" }));
  }

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current;
    if (!d) return;
    const scale = OUT / e.currentTarget.getBoundingClientRect().width;
    setPos({ x: d.px + (e.clientX - d.x) * scale, y: d.py + (e.clientY - d.y) * scale });
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Fit photo to square" className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-3">
      <div className="max-h-[96vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-xl sm:p-5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-heading text-base font-semibold text-deep">Fit photo to square{count > 1 ? ` (${index + 1} of ${count})` : ""}</h2>
          <button type="button" onClick={onCancel} aria-label="Cancel upload" className="rounded-lg p-1.5 hover:bg-muted"><X className="size-5" /></button>
        </div>
        <p className="mb-2 text-xs text-muted-foreground">Drag the photo to move it. Use Zoom to make the product bigger or smaller inside the square.</p>
        <div className="grid place-items-center rounded-xl bg-muted/60 p-2">
          {img ? (
            <canvas
              ref={canvasRef}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={() => (drag.current = null)}
              className="aspect-square w-full max-w-[420px] cursor-move touch-none rounded-lg border shadow-sm"
            />
          ) : (
            <Loader2 className="my-16 size-6 animate-spin text-muted-foreground" />
          )}
        </div>
        <label className="mt-3 flex items-center gap-3 text-sm">
          <span className="w-14 shrink-0 text-muted-foreground">Zoom</span>
          <input type="range" min={0.4} max={3} step={0.02} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-[#4B0082]" />
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <button type="button" onClick={() => { setZoom(1); setPos({ x: 0, y: 0 }); }} className="rounded-full border px-3 py-1 font-semibold">Fit whole photo</button>
          <button type="button" onClick={() => { if (img) setZoom(Math.max(img.naturalWidth, img.naturalHeight) / Math.min(img.naturalWidth, img.naturalHeight)); setPos({ x: 0, y: 0 }); }} className="rounded-full border px-3 py-1 font-semibold">Fill square</button>
          <button type="button" onClick={() => setPos({ x: 0, y: 0 })} className="rounded-full border px-3 py-1 font-semibold">Centre</button>
          <span className="ml-auto flex items-center gap-1">
            Background
            {["#ffffff", "#f3f4f6"].map((c) => (
              <button key={c} type="button" aria-label={c === "#ffffff" ? "White" : "Light grey"} onClick={() => setBg(c)} className={`size-6 rounded-full border-2 ${bg === c ? "border-royal" : "border-border"}`} style={{ background: c }} />
            ))}
          </span>
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onKeep} className="h-10 rounded-lg border px-4 text-sm font-medium">Keep original</button>
          <button type="button" disabled={!img || busy} onClick={use} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-4 text-sm font-semibold text-white disabled:opacity-50">
            {busy ? <Loader2 className="size-4 animate-spin" /> : null} Use square photo
          </button>
        </div>
      </div>
    </div>
  );
}
