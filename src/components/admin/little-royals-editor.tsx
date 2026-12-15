"use client";

import { useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, ImagePlus, Loader2, Trash2 } from "lucide-react";
import { SquareFitter } from "@/components/admin/catalog/square-fitter";
import { saveLittleRoyalsAction } from "@/features/marketing/little-royals-actions";
import { optimizeImage, randomFileId } from "@/lib/image-optimize";
import { publicStorageUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";

type Item = { image_path: string; name: string; caption: string };
const input = "h-10 w-full rounded-lg border px-3 text-sm outline-none focus:border-royal-300";

/** Admin list of kids' photos for the homepage "Little Kings & Queens" strip. Photos are fitted square first. */
export function LittleRoyalsEditor({ initial }: { initial: Item[] }) {
  const [items, setItems] = useState<Item[]>(initial);
  const [queue, setQueue] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);

  async function uploadOne(file: File) {
    setBusy(true);
    try {
      const img = await optimizeImage(file, 900);
      const path = `little-royals/${randomFileId()}.${img.extension}`;
      const { error } = await createClient().storage.from("category-images").upload(path, img.blob, { contentType: img.blob.type, cacheControl: "31536000", upsert: false });
      if (error) throw error;
      setItems((xs) => [...xs, { image_path: path, name: "", caption: "" }]);
      setMsg({ ok: true, text: "Photo added. Add a name if you like, then press Save." });
    } catch {
      setMsg({ ok: false, text: "Upload failed. Please try again." });
    } finally {
      setBusy(false);
    }
  }
  const next = (f: File) => {
    void uploadOne(f);
    setQueue((q) => q.slice(1));
  };
  const set = (i: number, patch: Partial<Item>) => setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const move = (i: number, d: number) => setItems((xs) => {
    const j = i + d;
    if (j < 0 || j >= xs.length) return xs;
    const c = [...xs];
    [c[i], c[j]] = [c[j], c[i]];
    return c;
  });
  const save = () =>
    start(async () => {
      const r = await saveLittleRoyalsAction(items);
      setMsg(r.ok ? { ok: true, text: "Saved. The homepage shows the new photos now." } : { ok: false, text: r.error ?? "Couldn't save." });
    });

  return (
    <div className="flex flex-col gap-4">
      {queue.length ? (
        <SquareFitter key={queue.length} file={queue[0]} index={0} count={queue.length} onUse={next} onKeep={() => next(queue[0])} onCancel={() => setQueue([])} />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <input ref={inputRef} id="lr-upload" type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" onChange={(e) => { setQueue(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        <label htmlFor="lr-upload" className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-royal px-4 text-sm font-semibold text-white hover:bg-royal-800">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} Add kids&apos; photos
        </label>
        <span className="text-xs text-muted-foreground">{items.length} photo{items.length === 1 ? "" : "s"} · each photo is fitted into a square</span>
      </div>
      {items.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((it, i) => (
            <li key={it.image_path} className="flex gap-3 rounded-xl border p-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- admin preview */}
              <img src={publicStorageUrl("category-images", it.image_path) ?? ""} alt="" className="size-24 shrink-0 rounded-lg object-cover" />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <input value={it.name} onChange={(e) => set(i, { name: e.target.value })} maxLength={40} placeholder="Name, e.g. Prince Ayaan" className={input} />
                <input value={it.caption} onChange={(e) => set(i, { caption: e.target.value })} maxLength={60} placeholder="Line, e.g. Electric Jeep · Tanur" className={input} />
                <div className="flex gap-1">
                  <button type="button" aria-label="Move up" onClick={() => move(i, -1)} className="grid size-8 place-items-center rounded-lg border"><ArrowUp className="size-4" /></button>
                  <button type="button" aria-label="Move down" onClick={() => move(i, 1)} className="grid size-8 place-items-center rounded-lg border"><ArrowDown className="size-4" /></button>
                  <button type="button" aria-label="Remove" onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} className="ml-auto grid size-8 place-items-center rounded-lg border text-danger"><Trash2 className="size-4" /></button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-muted/60 p-6 text-center text-sm text-muted-foreground">No photos yet. Add photos of kids with their KING DAY ride (with the parents&apos; permission).</p>
      )}
      {msg ? <p className={`rounded-lg px-3 py-2 text-sm ${msg.ok ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}>{msg.text}</p> : null}
      <button type="button" disabled={saving || busy} onClick={save} className="inline-flex h-11 w-fit items-center gap-2 rounded-xl bg-royal px-6 text-sm font-semibold text-white disabled:opacity-60">
        {saving ? <Loader2 className="size-4 animate-spin" /> : null} Save
      </button>
    </div>
  );
}
