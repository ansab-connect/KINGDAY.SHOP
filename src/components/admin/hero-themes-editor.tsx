"use client";

import { useState, useTransition } from "react";
import { CalendarPlus, Eye, Loader2, Plus, Power, Trash2 } from "lucide-react";
import { CampaignBannerFields, type PickOption } from "@/components/admin/campaign-banner-fields";
import { DecorCardsFields } from "@/components/admin/decor-cards-fields";
import { SingleImageUpload } from "@/components/admin/form/single-image-upload";
import { HeroStage } from "@/components/store/hero/hero-stage";
import { saveHeroThemesAction } from "@/features/marketing/hero-theme-actions";
import {
  COSTUMES,
  DECORS,
  LIGHT_DECORS,
  EFFECTS,
  EMPTY_BANNER,
  KINDS,
  MONTHLY_CAMPAIGNS,
  resolveDecor,
  resolveHeroTheme,
  SCENES,
  todayInIndia,
  type HeroTheme,
  type HeroThemesValue,
} from "@/features/marketing/hero-theme-config";
import { publicStorageUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";

const inputCls = "h-10 w-full min-w-0 rounded-lg border bg-white px-3 text-base text-deep outline-none focus-visible:border-royal focus-visible:ring-2 focus-visible:ring-royal/20 sm:text-sm";
const KIND_LABEL = { default: "Default (all season)", season: "Season", festival: "Festival / campaign" } as const;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "theme";

/** Seasonal hero themes: dates, colours, effects, costumes and up to 4 scenes each, with a live preview. */
export function HeroThemesEditor({ initial, categories = [], products = [] }: { initial: HeroThemesValue; categories?: { slug: string; name: string }[]; products?: PickOption[] }) {
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const live = resolveHeroTheme(value, todayInIndia());

  const set = (id: string, patch: Partial<HeroTheme>) => setValue((v) => ({ ...v, themes: v.themes.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  const add = () => {
    let id = "campaign";
    for (let n = 2; value.themes.some((t) => t.id === id); n++) id = `campaign-${n}`;
    const today = todayInIndia();
    const theme: HeroTheme = { id, name: "New campaign", kind: "festival", enabled: false, starts_on: today, ends_on: today, yearly: false, sky: ["#1a0f2e", "#4b0082"], accent: "#d4af37", effect: "sparkles", costume: "none", scenes: [{ preset: "castle", image_path: null }, { preset: "park", image_path: null }, { preset: "road", image_path: null }], banner: { ...EMPTY_BANNER } };
    setValue((v) => ({ ...v, themes: [...v.themes, theme] }));
    setOpen(id);
  };

  const activate = (id: string) => setValue((v) => ({ ...v, mode: "campaign", active_id: id, themes: v.themes.map((t) => (t.id === id ? { ...t, enabled: true } : t)) }));
  const missingMonthly = MONTHLY_CAMPAIGNS.filter((m) => !value.themes.some((t) => t.id === m.id));

  return (
    <div className="flex flex-col gap-4">
      {/* Website mode: what the homepage hero and the site's season colours follow. */}
      <fieldset className="rounded-xl border-2 border-royal/30 p-4">
        <legend className="px-1 font-heading text-sm font-semibold text-deep">Website theme</legend>
        <div className="flex flex-wrap gap-2">
          {([
            ["standard", "STANDARD (normal KING DAY)"],
            ["auto", "Automatic (by campaign dates)"],
          ] as const).map(([m, label]) => (
            <button key={m} type="button" onClick={() => setValue((v) => ({ ...v, mode: m }))} className={cn("h-10 rounded-lg border px-4 text-sm font-semibold", value.mode === m ? "border-royal bg-royal text-white" : "text-deep hover:bg-muted")}>
              {label}
            </button>
          ))}
          <select
            aria-label="Activate a campaign"
            value={value.mode === "campaign" ? (value.active_id ?? "") : ""}
            onChange={(e) => (e.target.value ? activate(e.target.value) : setValue((v) => ({ ...v, mode: "auto", active_id: null })))}
            className={cn("h-10 rounded-lg border px-3 text-sm font-semibold", value.mode === "campaign" ? "border-gold bg-gold-100 text-deep" : "text-deep")}
          >
            <option value="">Activate a campaign…</option>
            {value.themes.filter((t) => t.kind !== "default").map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <p className="mt-3 text-sm text-royal-800">
          Live on the website after saving: <strong>{live.name}</strong>
          {value.mode === "auto" ? " (festivals win over seasons, seasons over the default)." : value.mode === "standard" ? " (seasonal campaigns hidden)." : " (stays until you change it)."}
        </p>
      </fieldset>

      {value.themes.map((t) => {
        const expanded = open === t.id;
        return (
          <div key={t.id} className={cn("rounded-xl border", t.id === live.id && "border-gold")}>
            <div className="flex flex-wrap items-center gap-3 p-3">
              <span aria-hidden className="size-9 shrink-0 rounded-lg ring-1 ring-black/10" style={{ background: `linear-gradient(135deg, ${t.sky[0]}, ${t.sky[1]})` }} />
              <button type="button" onClick={() => setOpen(expanded ? null : t.id)} className="min-w-0 flex-1 text-left">
                <span className="block truncate font-semibold text-deep">{t.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {KIND_LABEL[t.kind]}
                  {t.kind !== "default" ? ` · ${t.starts_on ?? "?"} → ${t.ends_on ?? "?"}${t.yearly ? " (every year)" : ""}` : value.default_id === t.id ? " · Default" : ""}
                  {t.id === live.id ? " · Live today" : ""}
                </span>
              </button>
              <label className="inline-flex items-center gap-2 text-sm" title="Off = never shown, not even by its dates">
                <input type="checkbox" checked={t.enabled} onChange={(e) => set(t.id, { enabled: e.target.checked })} className="size-4 accent-royal" /> On
              </label>
              {t.kind !== "default" ? (
                value.mode === "campaign" && value.active_id === t.id ? (
                  <button type="button" onClick={() => setValue((v) => ({ ...v, mode: "auto", active_id: null }))} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-gold px-3 text-sm font-semibold text-deep">
                    <Power aria-hidden className="size-4" /> Active · Deactivate
                  </button>
                ) : (
                  <button type="button" onClick={() => activate(t.id)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold text-deep hover:bg-muted">
                    <Power aria-hidden className="size-4" /> Activate
                  </button>
                )
              ) : null}
              <button type="button" onClick={() => setPreview(preview === t.id ? null : t.id)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold text-royal hover:bg-royal-50">
                <Eye aria-hidden className="size-4" /> Preview
              </button>
            </div>

            {preview === t.id ? (
              <div className="px-3 pb-3">
                <HeroStage theme={{ ...t, sceneUrls: t.scenes.map((s) => publicStorageUrl("category-images", s.image_path)) }} characters={[]} className="h-64 w-full max-w-xl rounded-2xl bg-deep sm:h-80" />
              </div>
            ) : null}

            {expanded ? (
              <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-deep">Name</span>
                  <input value={t.name} maxLength={40} onChange={(e) => set(t.id, { name: e.target.value })} className={inputCls} />
                </label>
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-deep">Type</span>
                  <select value={t.kind} onChange={(e) => set(t.id, { kind: e.target.value as HeroTheme["kind"] })} className={inputCls}>
                    {KINDS.map((k) => (
                      <option key={k} value={k}>{KIND_LABEL[k]}</option>
                    ))}
                  </select>
                </label>
                {t.kind === "default" ? (
                  <label className="inline-flex items-center gap-2 text-sm sm:col-span-2">
                    <input type="radio" name="default-theme" checked={value.default_id === t.id} onChange={() => setValue((v) => ({ ...v, default_id: t.id }))} className="accent-royal" />
                    Use as the default theme
                  </label>
                ) : (
                  <>
                    <label className="flex flex-col gap-1.5 text-sm">
                      <span className="font-medium text-deep">Start date</span>
                      <input type="date" value={t.starts_on ?? ""} onChange={(e) => set(t.id, { starts_on: e.target.value || null })} className={inputCls} />
                    </label>
                    <label className="flex flex-col gap-1.5 text-sm">
                      <span className="font-medium text-deep">End date</span>
                      <input type="date" value={t.ends_on ?? ""} onChange={(e) => set(t.id, { ends_on: e.target.value || null })} className={inputCls} />
                    </label>
                    <label className="inline-flex items-center gap-2 text-sm sm:col-span-2">
                      <input type="checkbox" checked={t.yearly} onChange={(e) => set(t.id, { yearly: e.target.checked })} className="size-4 accent-royal" />
                      Repeat every year on these dates (turn off for festivals whose date changes, like Onam)
                    </label>
                  </>
                )}
                <div className="flex flex-wrap gap-4 text-sm sm:col-span-2">
                  {(["Sky top", "Sky bottom", "Accent / lighting"] as const).map((label, i) => (
                    <label key={label} className="flex items-center gap-2">
                      <input
                        type="color"
                        value={i < 2 ? t.sky[i] : t.accent}
                        onChange={(e) => set(t.id, i === 0 ? { sky: [e.target.value, t.sky[1]] } : i === 1 ? { sky: [t.sky[0], e.target.value] } : { accent: e.target.value })}
                        className="h-9 w-12 rounded border"
                      />
                      {label}
                    </label>
                  ))}
                </div>
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-deep">Decoration effect</span>
                  <select value={t.effect} onChange={(e) => set(t.id, { effect: e.target.value as HeroTheme["effect"] })} className={inputCls}>
                    {EFFECTS.map((x) => (
                      <option key={x} value={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-deep">Character costume</span>
                  <select value={t.costume} onChange={(e) => set(t.id, { costume: e.target.value as HeroTheme["costume"] })} className={inputCls}>
                    {COSTUMES.map((x) => (
                      <option key={x} value={x}>{x}</option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-medium text-deep">Whole-site decorations</span>
                  <select value={t.decor ?? "auto"} onChange={(e) => set(t.id, { decor: e.target.value as HeroTheme["decor"] })} className={inputCls}>
                    {DECORS.filter((x) => t.kind !== "default" || x === "auto" || x === "none" || LIGHT_DECORS.includes(x)).map((x) => (
                      <option key={x} value={x}>{x === "auto" ? `auto (${resolveDecor({ ...t, decor: "auto" })})` : x}</option>
                    ))}
                  </select>
                  <span className="text-xs text-muted-foreground">Decorates every store page (home, shop, products) while this theme is live. &quot;snowfall&quot; (snow and gifts) and &quot;newyear&quot; (gold confetti) only add falling bits, and also work on STANDARD.</span>
                </label>
                {t.kind !== "default" && resolveDecor(t) !== "none" ? (
                  <DecorCardsFields value={t.decor_cards} categories={categories} products={products} onChange={(decor_cards) => set(t.id, { decor_cards })} />
                ) : null}

                <div className="sm:col-span-2">
                  <p className="mb-2 text-sm font-medium text-deep">Scenes (3–4, change every 3.5 seconds)</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {t.scenes.map((s, i) => (
                      <div key={i} className="flex gap-3 rounded-lg border p-3">
                        <SingleImageUpload
                          id={`hero-${t.id}-${i}`}
                          label="Banner image (optional)"
                          bucket="category-images"
                          folder="hero"
                          value={s.image_path}
                          maxEdge={1400}
                          onChange={(image_path) => set(t.id, { scenes: t.scenes.map((x, j) => (j === i ? { ...x, image_path } : x)) })}
                        />
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                          <label className="flex flex-col gap-1 text-xs">
                            <span className="text-muted-foreground">Drawn scene (used when there is no image, or it fails to load)</span>
                            <select value={s.preset} onChange={(e) => set(t.id, { scenes: t.scenes.map((x, j) => (j === i ? { ...x, preset: e.target.value as typeof s.preset } : x)) })} className={inputCls}>
                              {SCENES.map((x) => (
                                <option key={x} value={x}>{x}</option>
                              ))}
                            </select>
                          </label>
                          <button type="button" disabled={t.scenes.length <= 1} onClick={() => set(t.id, { scenes: t.scenes.filter((_, j) => j !== i) })} className="inline-flex w-fit items-center gap-1 text-xs font-semibold text-danger disabled:opacity-40">
                            <Trash2 aria-hidden className="size-3.5" /> Remove scene
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  {t.scenes.length < 4 ? (
                    <button type="button" onClick={() => set(t.id, { scenes: [...t.scenes, { preset: "park", image_path: null }] })} className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-royal hover:underline">
                      <Plus aria-hidden className="size-4" /> Add scene
                    </button>
                  ) : null}
                </div>

                <CampaignBannerFields theme={t} categories={categories} products={products} onChange={(banner) => set(t.id, { banner })} />

                <button
                  type="button"
                  disabled={value.themes.length <= 1 || value.default_id === t.id}
                  onClick={() => window.confirm(`Delete the theme "${t.name}"?`) && setValue((v) => ({ ...v, themes: v.themes.filter((x) => x.id !== t.id) }))}
                  className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-danger disabled:opacity-40"
                >
                  <Trash2 aria-hidden className="size-4" /> Delete theme
                </button>
              </div>
            ) : null}
          </div>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={add} disabled={value.themes.length >= 30} className="inline-flex h-10 items-center gap-1.5 rounded-lg border px-4 text-sm font-semibold text-deep hover:bg-muted disabled:opacity-50">
          <Plus aria-hidden className="size-4" /> Add theme
        </button>
        {missingMonthly.length ? (
          <button
            type="button"
            onClick={() => setValue((v) => ({ ...v, themes: [...v.themes, ...missingMonthly].slice(0, 30) }))}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-gold px-4 text-sm font-semibold text-deep hover:bg-gold-100"
          >
            <CalendarPlus aria-hidden className="size-4" /> Add monthly sale campaigns ({missingMonthly.length})
          </button>
        ) : null}
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setMsg(null);
              // New themes get an ID from their name once.
              const themes = value.themes.map((t) => (t.id.startsWith("campaign") && t.name !== "New campaign" ? { ...t, id: uniqueId(slug(t.name), t.id, value.themes) } : t));
              const res = await saveHeroThemesAction({ ...value, themes });
              if (res.ok) setValue((v) => ({ ...v, themes }));
              setMsg(res.ok ? { ok: true, text: "Saved. The live website updates within a minute." } : { ok: false, text: res.error ?? "Couldn't save." });
            })
          }
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-5 text-sm font-semibold text-white hover:bg-royal-800 disabled:opacity-60"
        >
          {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null} Save themes
        </button>
        {msg ? <p role="status" className={cn("text-sm", msg.ok ? "text-success" : "text-danger")}>{msg.text}</p> : null}
      </div>
    </div>
  );
}

function uniqueId(base: string, own: string, themes: HeroTheme[]) {
  let id = base;
  for (let n = 2; themes.some((t) => t.id === id && t.id !== own); n++) id = `${base}-${n}`;
  return id;
}
