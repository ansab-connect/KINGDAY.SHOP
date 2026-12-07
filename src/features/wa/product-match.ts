import { productDoc, rank, tokens } from "@/features/catalog/search";
import type { StoreProduct } from "@/features/catalog/types";

/**
 * Finds catalogue products for a customer message or photo description. Runs on the cached
 * catalogue snapshot (no extra database queries) and sends the AI only a handful of
 * compact product lines, so prompts stay small.
 */

export const MAIN_CATEGORIES = [
  { key: "jeep_car", label: "JEEP / CAR", words: ["jeep", "car", "cars", "jeeps", "suv", "truck", "ride on car", "ride-on"] },
  { key: "scooter", label: "SCOOTER / VESPA", words: ["scooter", "scooty", "vespa", "skate"] },
  { key: "bike", label: "BIKE", words: ["bike", "bikes", "motorbike", "motorcycle", "atv", "quad"] },
  { key: "toys", label: "TOYS", words: ["toy", "toys", "doll", "puzzle", "game", "baby", "walker", "rocker"] },
  { key: "cycles", label: "CYCLES", words: ["cycle", "cycles", "bicycle", "bicycles", "tricycle", "trike", "gear cycle", "mtb"] },
] as const;
export type MainCategory = (typeof MAIN_CATEGORIES)[number]["key"];

export function mainCategoryOf(p: Pick<StoreProduct, "name" | "category">): MainCategory | null {
  const hay = ` ${[p.category.name, ...(p.category.path ?? []), p.category.parentSlug ?? "", p.name].join(" ").toLowerCase().replace(/[-_]/g, " ")} `;
  // Cycles first ("electric cycle" is a cycle, not a bike); scooters before bikes.
  for (const key of ["cycles", "scooter", "jeep_car", "bike", "toys"] as const) {
    const c = MAIN_CATEGORIES.find((m) => m.key === key)!;
    if (c.words.some((w) => hay.includes(` ${w} `) || hay.includes(` ${w}s `))) return key;
  }
  return null;
}

export type Candidate = { key: string; product: StoreProduct; main: MainCategory | null };

/** Words that carry no product meaning in shop chats (EN + Manglish). */
const STOP = new Set([
  "hi", "hello", "price", "rate", "vila", "ethra", "how", "much", "what", "is", "the", "a", "an", "for", "my", "me", "i", "want",
  "need", "venam", "undo", "undu", "available", "please", "pls", "plz", "kittumo", "details", "show", "send", "photo", "photos",
  "pic", "pics", "do", "you", "have", "any", "of", "to", "in", "and", "or", "with", "this", "that", "it", "can", "aano", "ano", "aanu",
  "ille", "alle", "sir", "madam", "website", "link", "url", "site", "give", "tell", "about", "more", "info", "information",
  "know", "like", "looking", "buy", "get", "from", "your", "there", "is", "are", "which", "best", "good", "new", "one", "chetta", "ikka", "kunjinu", "kid", "kids", "child", "children", "year", "years", "old", "age", "vayas",
]);

/** Malayalam-script product words → catalogue (English) words. */
const ML_WORDS: [RegExp, string][] = [
  [/സൈക്കിൾ|സൈക്കിള്/g, " cycle "],
  [/ജീപ്പ്|ജീപ്/g, " jeep "],
  [/കാർ|കാറ്/g, " car "],
  [/ബൈക്ക്|ബൈക്/g, " bike "],
  [/സ്കൂട്ടർ|സ്കൂട്ടി/g, " scooter "],
  [/വെസ്പ/g, " vespa "],
  [/കളിപ്പാട്ട\S*/g, " toy "],
  [/ബാറ്ററി/g, " battery "],
  [/ഇലക്ട്രിക്/g, " electric "],
  [/റിമോട്ട്/g, " remote "],
  [/ഗിയർ/g, " gear "],
];
export function toCatalogueWords(text: string): string {
  let t = text;
  for (const [re, w] of ML_WORDS) t = t.replace(re, w);
  return t;
}

export function searchWords(text: string): string {
  return tokens(toCatalogueWords(text))
    .filter((w) => !STOP.has(w))
    .slice(0, 12)
    .join(" ");
}

/** Budget in rupees mentioned in a message ("under 15000", "15k", "₹12,000"). */
export function budgetFrom(text: string): number | null {
  const t = text.toLowerCase().replace(/,/g, "");
  const k = t.match(/(\d{1,3}(?:\.\d)?)\s*k\b/);
  if (k) return Math.round(Number(k[1]) * 1000);
  const m = t.match(/(?:₹|rs\.?|inr|under|below|budget|within|around|upto|up to)\s*(\d{3,6})/);
  return m ? Number(m[1]) : null;
}

/**
 * Up to `limit` candidates: products matching the words (and category hint), then the
 * products this customer already asked about, so follow-up questions keep context.
 */
export function findCandidates(
  products: StoreProduct[],
  opts: { text: string; categoryHint?: MainCategory | null; interestIds?: string[]; budgetRupees?: number | null; limit?: number },
): Candidate[] {
  const limit = opts.limit ?? 6;
  const live = products.filter((p) => p.price > 0);
  const picked: StoreProduct[] = [];
  const add = (p: StoreProduct | undefined) => {
    if (p && !picked.includes(p) && picked.length < limit) picked.push(p);
  };
  const words = searchWords(opts.text);
  let pool = live;
  const hinted = opts.categoryHint ?? hintFromText(opts.text);
  if (hinted) {
    const inCat = live.filter((p) => mainCategoryOf(p) === hinted);
    if (inCat.length) pool = inCat;
  }
  if (words) {
    let ranked = rank(pool, words, (p) => productDoc(p)).items;
    // No product has most of the words: try each word on its own (e.g. "JCB" in a long sentence).
    if (!ranked.length) {
      const seen = new Set<StoreProduct>();
      for (const w of words.split(" ").filter((x) => x.length >= 3)) for (const p of rank(pool, w, (x) => productDoc(x)).items.slice(0, 3)) seen.add(p);
      ranked = [...seen];
    }
    const usable = ranked.length ? ranked : hinted ? pool : [];
    const budget = opts.budgetRupees ? opts.budgetRupees * 100 : null;
    const sorted = budget ? [...usable].sort((a, b) => Number(a.price > budget * 1.1) - Number(b.price > budget * 1.1)) : usable;
    for (const p of sorted.slice(0, limit)) add(p);
  } else if (hinted) {
    const budget = opts.budgetRupees ? opts.budgetRupees * 100 : null;
    const sorted = [...pool].sort((a, b) => (budget ? Math.abs(a.price - budget) - Math.abs(b.price - budget) : Number(b.isBestseller) - Number(a.isBestseller)));
    for (const p of sorted.slice(0, limit)) add(p);
  }
  // In-stock first, so the AI recommends what can actually be sold.
  picked.sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0));
  for (const id of opts.interestIds ?? []) {
    if (picked.length >= limit + 2) break;
    const p = live.find((x) => x.id === id);
    if (p && !picked.includes(p)) picked.push(p);
  }
  return picked.map((p, i) => ({ key: `P${i + 1}`, product: p, main: mainCategoryOf(p) }));
}

export function hintFromText(text: string): MainCategory | null {
  const t = ` ${toCatalogueWords(text).toLowerCase().replace(/[^a-z\s]/g, " ")} `;
  for (const key of ["cycles", "scooter", "jeep_car", "bike", "toys"] as const) {
    const c = MAIN_CATEGORIES.find((m) => m.key === key)!;
    if (c.words.some((w) => t.includes(` ${w} `))) return key;
  }
  return null;
}

const rupees = (paise: number) => `Rs ${Math.round(paise / 100).toLocaleString("en-IN")}`;

/** One compact line per candidate for the prompt (≈40–80 tokens each). */
export function candidateLines(c: Candidate[]): string {
  return c
    .map(({ key, product: p, main }) => {
      const stock = p.stock <= 0 ? "OUT OF STOCK" : p.stock <= 3 ? `only ${p.stock} left` : "in stock";
      const specs = p.specs
        .filter((s) => /batt|volt|motor|age|weight|load|capacity|speed|size|wheel|range|charg|seat|remote|warranty/i.test(s.label))
        .slice(0, 6)
        .map((s) => `${s.label}: ${s.value}`)
        .join("; ");
      const variants = p.variants.length > 1 ? ` | options: ${p.variants.slice(0, 6).map((v) => `${v.name} ${rupees(v.price)}${v.stock <= 0 ? " (out)" : ""}`).join(", ")}` : "";
      return `${key}: ${p.name} | ${main ? MAIN_CATEGORIES.find((m) => m.key === main)!.label : p.category.name} | price ${rupees(p.price)}${p.mrp > p.price ? ` (MRP ${rupees(p.mrp)})` : ""} | ${stock}${p.ageRange ? ` | age ${p.ageRange}` : ""}${p.bajajEmi === false ? "" : " | EMI available"}${specs ? ` | ${specs}` : ""}${variants}`;
    })
    .join("\n");
}

/** "Exact" only when words printed on the product / its model appear in the catalogue name. */
export function isExactMatch(visibleText: string, product: Pick<StoreProduct, "name" | "brand" | "sku">): boolean {
  const seen = tokens(visibleText).filter((w) => w.length >= 3 && !STOP.has(w));
  if (!seen.length) return false;
  const name = new Set(tokens(`${product.name} ${product.brand?.name ?? ""} ${product.sku}`));
  return seen.filter((w) => name.has(w)).length >= Math.min(2, seen.length);
}
