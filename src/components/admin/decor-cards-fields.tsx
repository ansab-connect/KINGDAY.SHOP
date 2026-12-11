"use client";

import { useState } from "react";
import type { PickOption } from "@/components/admin/campaign-banner-fields";
import { DEFAULT_DECOR_CARDS, type DecorCards } from "@/features/marketing/hero-theme-config";

const SCOPES: { id: DecorCards["scope"]; label: string }[] = [
  { id: "all", label: "Entire site" },
  { id: "categories", label: "Chosen categories" },
  { id: "products", label: "Chosen products" },
];

/** Which product cards wear the festive look while this theme is live. */
export function DecorCardsFields({
  value,
  categories,
  products,
  onChange,
}: {
  value: DecorCards | undefined;
  categories: { slug: string; name: string }[];
  products: PickOption[];
  onChange: (v: DecorCards) => void;
}) {
  const v: DecorCards = value ?? DEFAULT_DECOR_CARDS;
  const [q, setQ] = useState("");
  const set = (p: Partial<DecorCards>) => onChange({ ...v, ...p });
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const shown = products.filter((p) => v.product_ids.includes(p.id) || (q && p.name.toLowerCase().includes(q.toLowerCase()))).slice(0, 30);

  return (
    <div className="flex flex-col gap-2 text-sm sm:col-span-2">
      <span className="font-medium text-deep">Festive product cards</span>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Festive product cards">
        {SCOPES.map((s) => (
          <label key={s.id} className={`cursor-pointer rounded-full border px-3 py-1.5 ${v.scope === s.id ? "border-royal bg-royal text-white" : "bg-white"}`}>
            <input type="radio" className="sr-only" checked={v.scope === s.id} onChange={() => set({ scope: s.id })} />
            {s.label}
          </label>
        ))}
      </div>
      {v.scope === "categories" ? (
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => (
            <label key={c.slug} className="flex cursor-pointer items-center gap-1.5 rounded-lg border bg-white px-2 py-1">
              <input type="checkbox" className="size-4 accent-royal" checked={v.category_slugs.includes(c.slug)} onChange={() => set({ category_slugs: toggle(v.category_slugs, c.slug) })} />
              {c.name}
            </label>
          ))}
        </div>
      ) : null}
      {v.scope !== "products" ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-deep">Never in:</span>
          {categories.concat(v.exclude_slugs.filter((x) => !categories.some((c) => c.slug === x)).map((slug) => ({ slug, name: slug }))).map((c) => (
            <label key={c.slug} className="flex cursor-pointer items-center gap-1.5 rounded-lg border bg-white px-2 py-1 text-xs">
              <input type="checkbox" className="size-3.5 accent-royal" checked={v.exclude_slugs.includes(c.slug)} onChange={() => set({ exclude_slugs: toggle(v.exclude_slugs, c.slug) })} />
              {c.name}
            </label>
          ))}
        </div>
      ) : null}
      {v.scope === "products" ? (
        <div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products to add…" className="h-10 w-full rounded-lg border bg-white px-3" />
          <ul className="mt-2 flex max-h-48 flex-col gap-1 overflow-y-auto">
            {shown.map((p) => (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white">
                  <input type="checkbox" className="size-4 accent-royal" checked={v.product_ids.includes(p.id)} disabled={!v.product_ids.includes(p.id) && v.product_ids.length >= 100} onChange={() => set({ product_ids: toggle(v.product_ids, p.id) })} />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                </label>
              </li>
            ))}
            {!shown.length ? <li className="px-2 text-xs text-muted-foreground">{q ? "No match." : "Type to find products."}</li> : null}
          </ul>
          <p className="mt-1 text-xs text-muted-foreground">{v.product_ids.length} selected</p>
        </div>
      ) : null}
      <span className="text-xs text-muted-foreground">Chosen cards get a red frame, a “Christmas Deal” tag and a red Add button with a Santa hat.</span>
    </div>
  );
}
