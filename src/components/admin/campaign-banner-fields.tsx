"use client";

import { useState } from "react";
import { Monitor, Smartphone } from "lucide-react";
import { SingleImageUpload } from "@/components/admin/form/single-image-upload";
import { CampaignHero } from "@/components/store/hero/campaign-hero";
import type { HeroBanner, HeroTheme } from "@/features/marketing/hero-theme-config";
import { publicStorageUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";

export type PickOption = { id: string; name: string };
const inputCls = "h-10 w-full min-w-0 rounded-lg border bg-white px-3 text-base text-deep outline-none focus-visible:border-royal focus-visible:ring-2 focus-visible:ring-royal/20 sm:text-sm";

/** One campaign's hero banner: images, text, button, featured products and a desktop / mobile preview. */
export function CampaignBannerFields({
  theme,
  onChange,
  categories,
  products,
}: {
  theme: HeroTheme;
  onChange: (banner: HeroBanner) => void;
  categories: { slug: string; name: string }[];
  products: PickOption[];
}) {
  const b = theme.banner;
  const set = (patch: Partial<HeroBanner>) => onChange({ ...b, ...patch });
  const [view, setView] = useState<"desktop" | "mobile">("desktop");
  const [q, setQ] = useState("");
  const catHref = (slug: string) => `/categories/${slug}`;
  const destination = b.cta_href === "/offers" || b.cta_href === "/shop" ? b.cta_href : categories.some((c) => catHref(c.slug) === b.cta_href) ? b.cta_href : "custom";
  const shown = products.filter((p) => b.product_ids.includes(p.id) || (q && p.name.toLowerCase().includes(q.toLowerCase()))).slice(0, 30);

  return (
    <div className="flex flex-col gap-4 rounded-xl border border-gold/50 bg-gold-100/30 p-4 sm:col-span-2">
      <div>
        <p className="font-heading font-semibold text-deep">Campaign hero banner</p>
        <p className="text-xs text-muted-foreground">Shown as the first homepage section while this campaign is live. Without images, the animated scene shows with this headline and button.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <SingleImageUpload id={`banner-d-${theme.id}`} label="Desktop banner (wide, about 2100 × 800)" bucket="category-images" folder="hero" value={b.desktop_path} maxEdge={2400} onChange={(desktop_path) => set({ desktop_path })} />
        <SingleImageUpload id={`banner-m-${theme.id}`} label="Mobile banner (tall, about 1080 × 1350)" bucket="category-images" folder="hero" value={b.mobile_path} maxEdge={1400} onChange={(mobile_path) => set({ mobile_path })} />
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-deep">Headline</span>
          <input value={b.headline} maxLength={60} placeholder="NEW YEAR, NEW MOVES" onChange={(e) => set({ headline: e.target.value })} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-deep">Subtitle</span>
          <input value={b.subtitle} maxLength={140} onChange={(e) => set({ subtitle: e.target.value })} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-deep">Button text</span>
          <input value={b.cta_text} maxLength={30} placeholder="Shop the sale" onChange={(e) => set({ cta_text: e.target.value })} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium text-deep">Button goes to</span>
          <select value={destination} onChange={(e) => set({ cta_href: e.target.value === "custom" ? "" : e.target.value })} className={inputCls}>
            <option value="/offers">Offers page</option>
            <option value="/shop">All products (Shop)</option>
            {categories.map((c) => (
              <option key={c.slug} value={catHref(c.slug)}>Category: {c.name}</option>
            ))}
            <option value="custom">Other link…</option>
          </select>
          {destination === "custom" ? (
            <input value={b.cta_href} maxLength={300} placeholder="/products/... or https://..." onChange={(e) => set({ cta_href: e.target.value })} className={inputCls} />
          ) : null}
        </label>
      </div>

      <div>
        <p className="text-sm font-medium text-deep">Featured products (up to 8, shown under the banner)</p>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products to add…" className={cn(inputCls, "mt-1.5")} />
        <ul className="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
          {shown.map((p) => {
            const on = b.product_ids.includes(p.id);
            return (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-white">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={!on && b.product_ids.length >= 8}
                    onChange={() => set({ product_ids: on ? b.product_ids.filter((x) => x !== p.id) : [...b.product_ids, p.id] })}
                    className="size-4 accent-royal"
                  />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                </label>
              </li>
            );
          })}
          {!shown.length ? <li className="px-2 text-xs text-muted-foreground">{q ? "No match." : "Type to find products."}</li> : null}
        </ul>
      </div>

      <div>
        <div className="flex items-center gap-2">
          <p className="text-sm font-medium text-deep">Preview</p>
          {(["desktop", "mobile"] as const).map((v) => (
            <button key={v} type="button" onClick={() => setView(v)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold", view === v ? "border-royal bg-royal text-white" : "text-deep")}>
              {v === "desktop" ? <Monitor aria-hidden className="size-3.5" /> : <Smartphone aria-hidden className="size-3.5" />} {v === "desktop" ? "Desktop" : "Mobile"}
            </button>
          ))}
        </div>
        <div className={cn("mt-2 overflow-hidden rounded-xl border bg-deep", view === "mobile" ? "w-64" : "w-full max-w-2xl")}>
          <CampaignHero
            preview={view}
            banner={b}
            desktopUrl={publicStorageUrl("category-images", b.desktop_path)}
            mobileUrl={publicStorageUrl("category-images", b.mobile_path)}
            sky={theme.sky}
            accent={theme.accent}
          />
        </div>
      </div>
    </div>
  );
}
