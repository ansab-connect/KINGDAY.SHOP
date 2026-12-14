"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Camera, Film, ImageIcon, Loader2, Plus, Trash2, X } from "lucide-react";
import { SingleImageUpload } from "@/components/admin/form/single-image-upload";
import { saveInstagramPostsAction } from "@/features/marketing/instagram-actions";
import { isSupabaseConfigured } from "@/lib/env";
import { randomFileId } from "@/lib/image-optimize";
import { publicStorageUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Kind = "photo" | "video" | "instagram";
type Post = { key: string; kind: Kind; url: string; image_path: string | null; video_path: string; caption: string };
const MAX = 48;
let seq = 0;
const key = () => `n${++seq}`;
const inputCls = "h-11 w-full min-w-0 rounded-lg border bg-white px-3 text-base text-deep outline-none focus-visible:border-royal focus-visible:ring-2 focus-visible:ring-royal/20 sm:text-sm";
const KIND_META: Record<Kind, { label: string; icon: typeof ImageIcon }> = {
  photo: { label: "Photo", icon: ImageIcon },
  video: { label: "Video clip", icon: Film },
  instagram: { label: "Instagram link", icon: Camera },
};

/** Royal Moments: photos, video clips and Instagram links. Order = order on the homepage (first 8 show, the rest behind "View more"). */
export function InstagramEditor({ initial }: { initial: { kind?: Kind; url: string; image_path: string; video_path?: string; caption: string }[] }) {
  const [posts, setPosts] = useState<Post[]>(() => initial.map((p, i) => ({ ...p, kind: p.kind ?? "instagram", video_path: p.video_path ?? "", key: `i${i}` })));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: string, patch: Partial<Post>) => setPosts((ps) => ps.map((p) => (p.key === k ? { ...p, ...patch } : p)));
  const move = (i: number, d: number) =>
    setPosts((ps) => {
      const next = [...ps];
      const [x] = next.splice(i, 1);
      next.splice(Math.max(0, Math.min(next.length, i + d)), 0, x);
      return next;
    });
  const add = (kind: Kind) => setPosts((ps) => [...ps, { key: key(), kind, url: "", image_path: null, video_path: "", caption: "" }]);
  const upload = async (k: string, file: File) => {
    if (!["video/mp4", "video/webm"].includes(file.type)) return setMsg({ ok: false, text: "Use an MP4 or WebM video." });
    if (file.size > 50 * 1024 * 1024) return setMsg({ ok: false, text: "Video must be 50 MB or smaller (a 15–30 second clip is best)." });
    setBusy(k);
    const path = `instagram/${randomFileId()}.${file.type === "video/webm" ? "webm" : "mp4"}`;
    const { error } = await createClient().storage.from("product-videos").upload(path, file, { contentType: file.type, cacheControl: "31536000" });
    setBusy(null);
    if (error) return setMsg({ ok: false, text: "Video upload failed." });
    set(k, { video_path: path });
    setMsg({ ok: true, text: "Video uploaded. Press Save gallery to publish it." });
  };

  return (
    <div className="flex flex-col gap-4">
      {posts.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet. The homepage shows only the Follow button until you add some.</p> : null}
      {posts.map((p, i) => {
        const Icon = KIND_META[p.kind].icon;
        return (
          <div key={p.key} className="rounded-xl border p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-deep">
                <span className="grid size-7 place-items-center rounded-full bg-royal-50 text-royal"><Icon aria-hidden className="size-3.5" /></span>
                {i + 1}. {KIND_META[p.kind].label}
                {i === 8 ? <span className="rounded-full bg-gold/20 px-2 py-0.5 text-[0.7rem] font-semibold text-gold-600">After “View more”</span> : null}
              </p>
              <div className="flex gap-1">
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-9 place-items-center rounded-lg border hover:bg-muted disabled:opacity-40"><ArrowUp className="size-4" /></button>
                <button type="button" aria-label="Move down" disabled={i === posts.length - 1} onClick={() => move(i, 1)} className="grid size-9 place-items-center rounded-lg border hover:bg-muted disabled:opacity-40"><ArrowDown className="size-4" /></button>
                <button type="button" aria-label="Remove" onClick={() => setPosts((ps) => ps.filter((x) => x.key !== p.key))} className="grid size-9 place-items-center rounded-lg text-danger hover:bg-danger-soft"><Trash2 className="size-4" /></button>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-[15rem_minmax(0,1fr)]">
              <SingleImageUpload
                id={`ig-${p.key}`}
                label={p.kind === "photo" ? "Photo" : "Cover picture (optional)"}
                bucket="category-images"
                folder="instagram"
                value={p.image_path}
                onChange={(image_path) => set(p.key, { image_path })}
                maxEdge={p.kind === "photo" ? 1200 : 800}
              />
              <div className="flex flex-col gap-3">
                {p.kind !== "photo" ? (
                  <VideoField id={`igv-${p.key}`} value={p.video_path} required={p.kind === "video"} busy={busy === p.key} onUpload={(f) => upload(p.key, f)} onClear={() => set(p.key, { video_path: "" })} />
                ) : null}
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-deep">Instagram post link{p.kind === "instagram" ? "" : <span className="font-normal text-muted-foreground"> (optional, tap opens it)</span>}</span>
                  <input value={p.url} onChange={(e) => set(p.key, { url: e.target.value })} placeholder="https://www.instagram.com/reel/…" className={inputCls} />
                </label>
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-deep">Caption <span className="font-normal text-muted-foreground">(optional)</span></span>
                  <input value={p.caption} onChange={(e) => set(p.key, { caption: e.target.value })} maxLength={150} className={inputCls} />
                </label>
              </div>
            </div>
          </div>
        );
      })}
      <div className="flex flex-wrap items-center gap-2">
        {(Object.keys(KIND_META) as Kind[]).map((k) => {
          const Icon = KIND_META[k].icon;
          return (
            <button key={k} type="button" disabled={posts.length >= MAX} onClick={() => add(k)} className="inline-flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold text-deep hover:bg-muted disabled:opacity-50">
              <Plus aria-hidden className="size-4" /> <Icon aria-hidden className="size-4 text-royal" /> {KIND_META[k].label}
            </button>
          );
        })}
        <button
          type="button"
          disabled={pending || busy !== null}
          onClick={() =>
            start(async () => {
              setMsg(null);
              const res = await saveInstagramPostsAction(posts.map(({ kind, url, image_path, video_path, caption }) => ({ kind, url, image_path: image_path ?? "", video_path, caption })));
              setMsg(res.ok ? { ok: true, text: "Saved. The homepage shows these moments now." } : { ok: false, text: res.error ?? "Couldn't save." });
            })
          }
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-5 text-sm font-semibold text-white hover:bg-royal-800 disabled:opacity-60"
        >
          {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null} Save gallery
        </button>
        {msg ? <p role={msg.ok ? "status" : "alert"} className={cn("text-sm", msg.ok ? "text-success" : "text-danger")}>{msg.text}</p> : null}
      </div>
    </div>
  );
}

/** A video clip: the homepage plays it on its own (muted, looping, only while on screen). */
function VideoField({ id, value, required, busy, onUpload, onClear }: { id: string; value: string; required: boolean; busy: boolean; onUpload: (f: File) => void; onClear: () => void }) {
  const src = value ? publicStorageUrl("product-videos", value) : null;
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium text-deep">Video clip — plays automatically {required ? null : <span className="font-normal text-muted-foreground">(optional)</span>}</span>
      {src ? (
        <div className="flex items-center gap-3">
          <video src={src} muted loop autoPlay playsInline className="h-24 w-14 rounded-md bg-deep object-cover" />
          <button type="button" onClick={onClear} className="inline-flex h-9 items-center gap-1 rounded-lg border px-3 text-xs font-semibold text-deep hover:bg-muted">
            <X aria-hidden className="size-3.5" /> Remove video
          </button>
        </div>
      ) : (
        <label htmlFor={id} className={cn("inline-flex h-11 w-fit cursor-pointer items-center gap-2 rounded-lg border border-dashed border-royal-300 px-4 font-semibold text-royal hover:bg-royal-50", busy && "pointer-events-none opacity-60")}>
          {busy ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Film aria-hidden className="size-4" />}
          {busy ? "Uploading…" : "Upload video (MP4)"}
          <input id={id} type="file" accept="video/mp4,video/webm" className="sr-only" disabled={busy || !isSupabaseConfigured} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onUpload(f); }} />
        </label>
      )}
      <span className="text-xs text-muted-foreground">A short 15–30 second clip is best. It plays muted, only while on screen.</span>
    </div>
  );
}
