"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FolderTree, Loader2, Search, Tag } from "lucide-react";
import { useLang } from "@/components/i18n/language-switcher";
import { track } from "@/lib/meta-pixel";
import { cn } from "@/lib/utils";

type Result = {
  products: { href: string; name: string; image: string | null; price: string; category: string }[];
  categories: { href: string; name: string; image: string | null; count: number }[];
  brands: { href: string; name: string }[];
  related?: boolean;
  suggestion: string | null;
};
type Option = { href: string; key: string };

/**
 * Header search with live suggestions (products with pictures, categories, brands) after two
 * letters. Arrow keys + Enter pick a suggestion; Enter on the text opens the full results page.
 * Works without JavaScript as a plain form to /shop?q=.
 */
export function SearchAutocomplete({ id, className }: { id: string; className?: string }) {
  const ml = useLang() === "ml";
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState("");
  const [data, setData] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return; // the panel only shows from two letters
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        if (r.ok) {
          setData((await r.json()) as Result);
          setActive(-1);
        }
      } catch {
        /* typing again cancels the previous request */
      } finally {
        if (!ctl.signal.aborted) setLoading(false);
      }
    }, 180);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const options: Option[] = data
    ? [
        ...data.categories.map((c) => ({ href: c.href, key: `c${c.href}` })),
        ...data.products.map((p) => ({ href: p.href, key: `p${p.href}` })),
        ...data.brands.map((b) => ({ href: b.href, key: `b${b.href}` })),
      ]
    : [];
  const term = q.trim();
  const showPanel = open && term.length >= 2 && (data !== null || loading);
  const idx = (key: string) => options.findIndex((o) => o.key === key);
  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  const optionClass = (key: string) => cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left", idx(key) === active ? "bg-royal-50" : "hover:bg-muted");

  return (
    <form
      ref={box}
      role="search"
      action="/shop"
      className={cn("relative", className)}
      onSubmit={(e) => {
        if (active >= 0 && options[active]) {
          e.preventDefault();
          go(options[active].href);
          return;
        }
        if (term) track("Search", { search_string: term });
        setOpen(false);
      }}
    >
      <label htmlFor={id} className="sr-only">{ml ? "ഉൽപ്പന്നങ്ങൾ തിരയുക" : "Search products"}</label>
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        id={id}
        name="q"
        type="search"
        autoComplete="off"
        role="combobox"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 && options[active] ? `${listId}-${active}` : undefined}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(options.length - 1, a + 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(-1, a - 1));
          } else if (e.key === "Escape") {
            setOpen(false);
            setActive(-1);
          }
        }}
        placeholder={ml ? "ജീപ്പ്, ബൈക്ക്, സ്കൂട്ടർ തിരയുക…" : "Search for jeeps, bikes, scooters, cycles…"}
        className="h-11 w-full rounded-full border border-input bg-white pr-14 pl-11 text-base shadow-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-royal-300 focus:ring-3 focus:ring-royal-100 sm:text-sm lg:h-12"
      />
      <button type="submit" aria-label={ml ? "തിരയുക" : "Search"} className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-royal text-white hover:bg-royal-800 lg:size-10">
        {loading ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Search aria-hidden className="size-4" />}
      </button>

      {showPanel ? (
        <div id={listId} role="listbox" className="absolute inset-x-0 top-full z-50 mt-2 max-h-[70vh] overflow-y-auto rounded-2xl border bg-white p-2 text-left shadow-lift">
          {data && data.categories.length ? (
            <div className="pb-1">
              <p className="px-3 pt-1 pb-1 text-[0.68rem] font-semibold tracking-wider text-muted-foreground uppercase">Categories</p>
              {data.categories.map((c) => (
                <button key={c.href} id={`${listId}-${idx(`c${c.href}`)}`} role="option" aria-selected={idx(`c${c.href}`) === active} type="button" onClick={() => go(c.href)} className={optionClass(`c${c.href}`)}>
                  <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-royal-50">
                    {/* eslint-disable-next-line @next/next/no-img-element -- small category thumbnail */}
                    {c.image ? <img src={c.image} alt="" className="size-full object-contain" /> : <FolderTree aria-hidden className="size-4 text-royal" />}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-deep">{c.name}</span>
                  <span className="text-xs text-muted-foreground">{c.count} items</span>
                </button>
              ))}
            </div>
          ) : null}
          {data && data.products.length ? (
            <div className="border-t pt-1">
              <p className="px-3 pt-1 pb-1 text-[0.68rem] font-semibold tracking-wider text-muted-foreground uppercase">{data.related ? "Related products" : "Products"}</p>
              {data.products.map((p) => (
                <button key={p.href} id={`${listId}-${idx(`p${p.href}`)}`} role="option" aria-selected={idx(`p${p.href}`) === active} type="button" onClick={() => go(p.href)} className={optionClass(`p${p.href}`)}>
                  <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg border bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element -- small product thumbnail */}
                    {p.image ? <img src={p.image} alt="" className="size-full object-contain" /> : <Search aria-hidden className="size-4 text-muted-foreground" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-sm font-semibold text-deep">{p.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{p.category}</span>
                  </span>
                  <span className="shrink-0 text-sm font-bold text-royal">{p.price}</span>
                </button>
              ))}
            </div>
          ) : null}
          {data && data.brands.length ? (
            <div className="border-t pt-1">
              <p className="px-3 pt-1 pb-1 text-[0.68rem] font-semibold tracking-wider text-muted-foreground uppercase">Brands</p>
              {data.brands.map((b) => (
                <button key={b.href} id={`${listId}-${idx(`b${b.href}`)}`} role="option" aria-selected={idx(`b${b.href}`) === active} type="button" onClick={() => go(b.href)} className={optionClass(`b${b.href}`)}>
                  <Tag aria-hidden className="size-4 text-royal" />
                  <span className="text-sm font-semibold text-deep">{b.name}</span>
                </button>
              ))}
            </div>
          ) : null}
          {data && !options.length ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">
              No matches for “{term}”.
              {data.suggestion ? (
                <> Did you mean <button type="button" className="font-semibold text-royal underline" onClick={() => setQ(data.suggestion!)}>{data.suggestion}</button>?</>
              ) : null}
            </p>
          ) : null}
          {data && data.suggestion && options.length ? (
            <p className="px-3 pt-1 text-xs text-muted-foreground">Did you mean <button type="button" className="font-semibold text-royal underline" onClick={() => setQ(data.suggestion!)}>{data.suggestion}</button>?</p>
          ) : null}
          <button type="submit" className="mt-1 flex w-full items-center gap-2 rounded-xl border-t px-3 py-2.5 text-sm font-semibold text-royal hover:bg-royal-50">
            <Search aria-hidden className="size-4" /> See all results for “{term}”
          </button>
        </div>
      ) : null}
    </form>
  );
}
