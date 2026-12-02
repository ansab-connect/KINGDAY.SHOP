"use client";

import { useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Crop, Eye, EyeOff, ImagePlus, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { ImageCropper } from "@/components/admin/form/image-cropper";
import { saveAboutAction } from "@/features/marketing/about-actions";
import { ABOUT_FOLDER, GALLERY_KEYS, GALLERY_LABELS, type AboutContent, type AboutPerson, type AboutSection, type GalleryKey } from "@/features/marketing/about-config";
import { optimizeImage, randomFileId } from "@/lib/image-optimize";
import { publicStorageUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const BUCKET = "category-images" as const;
const newId = () => randomFileId().slice(0, 12);
const url = (p: string) => publicStorageUrl(BUCKET, p) ?? "";

async function uploadImage(file: File, maxEdge = 1800): Promise<string> {
  const img = await optimizeImage(file, maxEdge);
  const path = `${ABOUT_FOLDER}/${randomFileId()}.${img.extension}`;
  const { error } = await createClient().storage.from(BUCKET).upload(path, img.blob, { contentType: img.blob.type, cacheControl: "31536000", upsert: false });
  if (error) throw new Error("Upload failed. Check your permissions and try again.");
  return path;
}

function move<T>(list: T[], i: number, by: -1 | 1): T[] {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

const input = "h-10 w-full rounded-lg border bg-white px-3 text-sm";
const area = "w-full rounded-lg border bg-white px-3 py-2 text-sm";
const iconBtn = "inline-flex size-8 items-center justify-center rounded-lg border text-deep hover:bg-muted disabled:opacity-30";

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-deep">{label}</span>
      {children}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

function Card({ title, children, aside }: { title: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-card p-5 shadow-card">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-base font-semibold text-deep">{title}</h2>
        {aside}
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

/** One picture: preview + crop / replace / remove. */
function PhotoSlot({ path, onChange, square = false, label = "Photo" }: { path: string; onChange: (p: string) => void; square?: boolean; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [crop, setCrop] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function put(file: File) {
    setBusy(true);
    setError(null);
    try {
      onChange(await uploadImage(file, 1200));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (ref.current) ref.current.value = "";
    }
  }
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-deep">{label}</span>
      <div className="flex items-center gap-3">
        <div className={cn("grid size-20 shrink-0 place-items-center overflow-hidden border bg-muted/50", square ? "rounded-full" : "rounded-xl")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- admin preview */}
          {path ? <img src={url(path)} alt="" className="size-full object-cover" /> : <ImagePlus className="size-6 text-muted-foreground" />}
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" onChange={(e) => e.target.files?.[0] && put(e.target.files[0])} />
          <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} {path ? "Replace" : "Upload"}
          </button>
          {path ? (
            <>
              <button type="button" onClick={() => setCrop(true)} className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium hover:bg-muted"><Crop className="size-4" /> Crop</button>
              <button type="button" onClick={() => onChange("")} className="inline-flex h-9 items-center gap-2 rounded-lg px-3 text-sm text-danger hover:bg-danger-soft"><Trash2 className="size-4" /> Remove</button>
            </>
          ) : null}
        </div>
      </div>
      {error ? <p className="text-xs text-danger">{error}</p> : null}
      {crop && path ? <ImageCropper src={url(path)} defaultRatio={square ? 1 : null} onCancel={() => setCrop(false)} onDone={async (f) => { await put(f); setCrop(false); }} /> : null}
    </div>
  );
}

function PersonEditor({ p, onChange, onRemove, onMove, first, last }: { p: AboutPerson; onChange: (p: AboutPerson) => void; onRemove: () => void; onMove: (by: -1 | 1) => void; first: boolean; last: boolean }) {
  const set = <K extends keyof AboutPerson>(k: K, v: AboutPerson[K]) => onChange({ ...p, [k]: v });
  const social = (k: keyof AboutPerson["socials"], v: string) => onChange({ ...p, socials: { ...p.socials, [k]: v } });
  return (
    <div className={cn("rounded-xl border p-4", p.active ? "bg-white" : "bg-muted/40")}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-deep">{p.name || "New person"} {p.active ? null : <span className="ml-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">Hidden</span>}</p>
        <div className="flex gap-1.5">
          <button type="button" className={iconBtn} disabled={first} onClick={() => onMove(-1)} aria-label="Move up"><ArrowUp className="size-4" /></button>
          <button type="button" className={iconBtn} disabled={last} onClick={() => onMove(1)} aria-label="Move down"><ArrowDown className="size-4" /></button>
          <button type="button" className={iconBtn} onClick={() => set("active", !p.active)} aria-label={p.active ? "Hide" : "Show"}>{p.active ? <Eye className="size-4" /> : <EyeOff className="size-4" />}</button>
          <button type="button" className={cn(iconBtn, "text-danger")} onClick={() => confirm(`Delete ${p.name || "this person"}?`) && onRemove()} aria-label="Delete"><Trash2 className="size-4" /></button>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Name"><input className={input} value={p.name} maxLength={80} onChange={(e) => set("name", e.target.value)} /></Field>
        <Field label="Designation"><input className={input} value={p.designation} maxLength={80} onChange={(e) => set("designation", e.target.value)} /></Field>
        <div className="md:col-span-2"><PhotoSlot path={p.photo} square onChange={(v) => set("photo", v)} /></div>
        <div className="md:col-span-2"><Field label="Bio"><textarea className={area} rows={3} maxLength={800} value={p.bio} onChange={(e) => set("bio", e.target.value)} /></Field></div>
        {(["instagram", "facebook", "linkedin", "x", "youtube", "website"] as const).map((k) => (
          <Field key={k} label={k === "x" ? "X (Twitter) link" : `${k.charAt(0).toUpperCase()}${k.slice(1)} link`}>
            <input className={input} type="url" placeholder="https://" value={p.socials[k]} onChange={(e) => social(k, e.target.value)} />
          </Field>
        ))}
      </div>
    </div>
  );
}

function SectionEditor({ s, onChange, onRemove, onMove, first, last }: { s: AboutSection; onChange: (s: AboutSection) => void; onRemove: () => void; onMove: (by: -1 | 1) => void; first: boolean; last: boolean }) {
  const setPeople = (people: AboutPerson[]) => onChange({ ...s, people });
  return (
    <div className={cn("rounded-2xl border-2 p-4", s.active ? "border-royal/20" : "border-dashed bg-muted/30")}>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <div className="min-w-48 flex-1"><Field label="Section title"><input className={input} value={s.title} maxLength={60} onChange={(e) => onChange({ ...s, title: e.target.value })} /></Field></div>
        <button type="button" className={iconBtn} disabled={first} onClick={() => onMove(-1)} aria-label="Move section up"><ArrowUp className="size-4" /></button>
        <button type="button" className={iconBtn} disabled={last} onClick={() => onMove(1)} aria-label="Move section down"><ArrowDown className="size-4" /></button>
        <button type="button" onClick={() => onChange({ ...s, active: !s.active })} className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold">
          {s.active ? <><Eye className="size-4" /> Shown</> : <><EyeOff className="size-4" /> Hidden</>}
        </button>
        <button type="button" className={cn(iconBtn, "text-danger")} onClick={() => confirm(`Delete the “${s.title}” section and everyone in it?`) && onRemove()} aria-label="Delete section"><Trash2 className="size-4" /></button>
      </div>
      <div className="flex flex-col gap-3">
        {s.people.map((p, i) => (
          <PersonEditor key={p.id} p={p} first={i === 0} last={i === s.people.length - 1}
            onChange={(np) => setPeople(s.people.map((x) => (x.id === p.id ? np : x)))}
            onRemove={() => setPeople(s.people.filter((x) => x.id !== p.id))}
            onMove={(by) => setPeople(move(s.people, i, by))} />
        ))}
        {s.people.length === 0 ? <p className="text-sm text-muted-foreground">Nobody in this section yet. Empty sections are not shown on the website.</p> : null}
        <button type="button" onClick={() => setPeople([...s.people, { id: newId(), name: "", designation: "", photo: "", bio: "", active: true, socials: { instagram: "", facebook: "", linkedin: "", x: "", youtube: "", website: "" } }])}
          className="inline-flex h-10 items-center justify-center gap-2 self-start rounded-lg border border-dashed px-4 text-sm font-semibold text-royal hover:bg-royal-50">
          <Plus className="size-4" /> Add person
        </button>
      </div>
    </div>
  );
}

function GalleryEditor({ list, onChange }: { list: AboutContent["galleries"][GalleryKey]; onChange: (l: AboutContent["galleries"][GalleryKey]) => void }) {
  const multi = useRef<HTMLInputElement>(null);
  const one = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [crop, setCrop] = useState<number | null>(null);
  const [replace, setReplace] = useState<number | null>(null);

  async function addMany(files: FileList) {
    setBusy(true);
    setError(null);
    const added: typeof list = [];
    try {
      for (const f of Array.from(files).slice(0, 30 - list.length)) added.push({ path: await uploadImage(f), caption: "" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      onChange([...list, ...added]);
      setBusy(false);
      if (multi.current) multi.current.value = "";
    }
  }
  async function replaceAt(i: number, f: File) {
    setBusy(true);
    setError(null);
    try {
      const path = await uploadImage(f);
      onChange(list.map((x, n) => (n === i ? { ...x, path } : x)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (one.current) one.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <input ref={multi} type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" onChange={(e) => e.target.files?.length && addMany(e.target.files)} />
      <input ref={one} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" onChange={(e) => e.target.files?.[0] && replace !== null && replaceAt(replace, e.target.files[0])} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={busy || list.length >= 30} onClick={() => multi.current?.click()} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-4 text-sm font-semibold text-white disabled:opacity-50">
          {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} Upload pictures
        </button>
        <span className="text-xs text-muted-foreground">Pick several at once. {list.length}/30 pictures.</span>
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      {list.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {list.map((g, i) => (
            <li key={`${g.path}-${i}`} className="overflow-hidden rounded-xl border bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element -- admin preview */}
              <img src={url(g.path)} alt="" className="aspect-[4/3] w-full object-cover" />
              <div className="flex flex-col gap-2 p-2">
                <input className="h-8 w-full rounded-md border px-2 text-xs" placeholder="Caption (optional)" maxLength={120} value={g.caption} onChange={(e) => onChange(list.map((x, n) => (n === i ? { ...x, caption: e.target.value } : x)))} />
                <div className="flex flex-wrap gap-1">
                  <button type="button" className={iconBtn} disabled={i === 0} onClick={() => onChange(move(list, i, -1))} aria-label="Move left"><ArrowUp className="size-4 -rotate-90" /></button>
                  <button type="button" className={iconBtn} disabled={i === list.length - 1} onClick={() => onChange(move(list, i, 1))} aria-label="Move right"><ArrowDown className="size-4 -rotate-90" /></button>
                  <button type="button" className={iconBtn} onClick={() => setCrop(i)} aria-label="Crop"><Crop className="size-4" /></button>
                  <button type="button" className={iconBtn} onClick={() => { setReplace(i); one.current?.click(); }} aria-label="Replace"><RefreshCw className="size-4" /></button>
                  <button type="button" className={cn(iconBtn, "text-danger")} onClick={() => onChange(list.filter((_, n) => n !== i))} aria-label="Remove"><Trash2 className="size-4" /></button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">No pictures yet. Empty galleries are not shown on the website.</p>
      )}
      {crop !== null && list[crop] ? (
        <ImageCropper src={url(list[crop].path)} onCancel={() => setCrop(null)} onDone={async (f) => { await replaceAt(crop, f); setCrop(null); }} />
      ) : null}
    </div>
  );
}

export function AboutEditor({ initial }: { initial: AboutContent }) {
  const [v, setV] = useState<AboutContent>(initial);
  const [tab, setTab] = useState<GalleryKey>("company");
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = <K extends keyof AboutContent>(k: K, val: AboutContent[K]) => setV((x) => ({ ...x, [k]: val }));

  function save() {
    setMsg(null);
    start(async () => {
      const r = await saveAboutAction(v);
      setMsg(r.ok ? { ok: true, text: "Saved. The About Us page shows it now." } : { ok: false, text: r.error ?? "Couldn't save." });
    });
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <Card title="Intro & story">
        <Field label="Headline"><input className={input} value={v.headline} maxLength={120} onChange={(e) => set("headline", e.target.value)} /></Field>
        <Field label="Introduction"><textarea className={area} rows={3} maxLength={1500} value={v.intro} onChange={(e) => set("intro", e.target.value)} /></Field>
        <Field label="Our story" hint="Leave a blank line between paragraphs."><textarea className={area} rows={6} maxLength={4000} value={v.story} onChange={(e) => set("story", e.target.value)} /></Field>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Vision"><textarea className={area} rows={4} maxLength={1000} value={v.vision} onChange={(e) => set("vision", e.target.value)} /></Field>
          <Field label="Mission"><textarea className={area} rows={4} maxLength={1000} value={v.mission} onChange={(e) => set("mission", e.target.value)} /></Field>
        </div>
      </Card>

      <Card title="Achievements" aside={<button type="button" onClick={() => set("achievements", [...v.achievements, { title: "", detail: "" }])} className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-semibold text-royal"><Plus className="size-4" /> Add</button>}>
        {v.achievements.length === 0 ? <p className="text-sm text-muted-foreground">No achievements yet (e.g. “5,000+ happy families”).</p> : null}
        {v.achievements.map((a, i) => (
          <div key={i} className="grid gap-2 rounded-xl border p-3 md:grid-cols-[1fr_2fr_auto]">
            <input className={input} placeholder="Title, e.g. 5,000+ families" maxLength={80} value={a.title} onChange={(e) => set("achievements", v.achievements.map((x, n) => (n === i ? { ...x, title: e.target.value } : x)))} />
            <input className={input} placeholder="Detail (optional)" maxLength={300} value={a.detail} onChange={(e) => set("achievements", v.achievements.map((x, n) => (n === i ? { ...x, detail: e.target.value } : x)))} />
            <div className="flex gap-1.5">
              <button type="button" className={iconBtn} disabled={i === 0} onClick={() => set("achievements", move(v.achievements, i, -1))} aria-label="Move up"><ArrowUp className="size-4" /></button>
              <button type="button" className={iconBtn} disabled={i === v.achievements.length - 1} onClick={() => set("achievements", move(v.achievements, i, 1))} aria-label="Move down"><ArrowDown className="size-4" /></button>
              <button type="button" className={cn(iconBtn, "text-danger")} onClick={() => set("achievements", v.achievements.filter((_, n) => n !== i))} aria-label="Delete"><Trash2 className="size-4" /></button>
            </div>
          </div>
        ))}
      </Card>

      <Card title="People sections" aside={<button type="button" onClick={() => set("sections", [...v.sections, { id: newId(), title: "New section", active: true, people: [] }])} className="inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-semibold text-royal"><Plus className="size-4" /> Add section</button>}>
        <p className="text-sm text-muted-foreground">Founder, Co-Founder, Chairman, Management Team and any others. Each section can hold several people. Hidden sections and people are kept but not shown.</p>
        {v.sections.map((s, i) => (
          <SectionEditor key={s.id} s={s} first={i === 0} last={i === v.sections.length - 1}
            onChange={(ns) => set("sections", v.sections.map((x) => (x.id === s.id ? ns : x)))}
            onRemove={() => set("sections", v.sections.filter((x) => x.id !== s.id))}
            onMove={(by) => set("sections", move(v.sections, i, by))} />
        ))}
      </Card>

      <Card title="Image galleries">
        <div role="tablist" className="flex flex-wrap gap-2">
          {GALLERY_KEYS.map((k) => (
            <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("rounded-full border px-4 py-1.5 text-sm font-semibold", tab === k ? "border-royal bg-royal text-white" : "text-deep hover:bg-muted")}>
              {GALLERY_LABELS[k]} ({v.galleries[k].length})
            </button>
          ))}
        </div>
        <GalleryEditor key={tab} list={v.galleries[tab]} onChange={(l) => set("galleries", { ...v.galleries, [tab]: l })} />
      </Card>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white/95 p-3 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-end gap-3">
          {msg ? <p role="status" className={cn("text-sm", msg.ok ? "text-success" : "text-danger")}>{msg.text}</p> : null}
          <a href="/about" target="_blank" className="inline-flex h-10 items-center rounded-lg border px-4 text-sm font-medium">View page</a>
          <button type="button" onClick={save} disabled={pending} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-5 text-sm font-semibold text-white disabled:opacity-50">
            {pending ? <Loader2 className="size-4 animate-spin" /> : null} Save About Us
          </button>
        </div>
      </div>
    </div>
  );
}
