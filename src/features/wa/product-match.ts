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

/** Words that don't narrow a section down ("electric jeep", "show all jeeps", "jeep models"). */
const BROAD = new Set([
  "electric", "battery", "kids", "kid", "baby", "children", "model", "models", "all", "full", "complete", "list", "options", "option",
  "variety", "varieties", "types", "type", "collection", "range", "ellam", "ellaam", "muzhuvan", "kanikku", "kanikkamo", "nokkatte",
  "ride", "on", "toy", "toys", "available", "stock", "latest", "new", "items", "item", "products", "product", "catalogue", "catalog",
]);

/**
 * True when the customer asks for a whole section ("jeep", "jeep undo?", "show all cycles")
 * rather than one product. Then the full section list is sent instead of 2–3 picks.
 */
export function isBroadCategoryAsk(text: string): MainCategory | null {
  const hint = hintFromText(text);
  if (!hint) return null;
  const sectionWords = new Set(MAIN_CATEGORIES.flatMap((m) => m.words.flatMap((w) => w.split(" "))));
  const rest = searchWords(text)
    .split(" ")
    .filter((w) => w && !sectionWords.has(w) && !sectionWords.has(w.replace(/s$/, "")) && !BROAD.has(w) && !/^\d+$/.test(w) && !/[ഀ-ൿ]/.test(w)); // leftover Malayalam words are fillers (ഉണ്ടോ, എത്ര)
  return rest.length === 0 ? hint : null;
}

/** Every live product of one section: in stock first, then by price (budget-aware). */
export function sectionProducts(products: StoreProduct[], section: MainCategory, budgetRupees: number | null = null): StoreProduct[] {
  let list = products.filter((p) => p.price > 0 && mainCategoryOf(p) === section);
  if (budgetRupees) {
    const within = list.filter((p) => p.price <= budgetRupees * 100 * 1.15);
    if (within.length) list = within;
  }
  return list.sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0) || a.price - b.price);
}

const LIST_TEXT = {
  en: {
    head: (label: string, n: number) => `Here's our full ${label} collection — ${n} model${n === 1 ? "" : "s"} 👇`,
    foot: "Which number do you like? Reply with the number and I'll send its photos and full details.",
    out: "out of stock",
    more: (n: number) => `+ ${n} more on our website`,
  },
  ml: {
    head: (label: string, n: number) => `നമ്മുടെ ${label} കളക്ഷനിൽ ഇപ്പോൾ ${n} മോഡലുകൾ ഉണ്ട് 👇`,
    foot: "ഏത് നമ്പർ ആണ് ഇഷ്ടമായത്? നമ്പർ അയച്ചാൽ അതിന്റെ ഫോട്ടോയും ഫുൾ ഡീറ്റെയിൽസും അയച്ചുതരാം.",
    out: "സ്റ്റോക്ക് ഇല്ല",
    more: (n: number) => `+ ${n} മോഡലുകൾ കൂടി വെബ്സൈറ്റിൽ`,
  },
  manglish: {
    head: (label: string, n: number) => `Nammude ${label} collection-il ippo ${n} models und 👇`,
    foot: "Ethu number aanu ishtapettathu? Number ayachaal athinte photos-um full details-um ayachu tharaam.",
    out: "stock illa",
    more: (n: number) => `+ ${n} models koode website-il`,
  },
} as const;

const SECTION_NAME: Record<MainCategory, { en: string; ml: string; manglish: string }> = {
  jeep_car: { en: "jeep & car", ml: "ജീപ്പ് / കാർ", manglish: "jeep & car" },
  scooter: { en: "scooter & Vespa", ml: "സ്കൂട്ടർ / വെസ്പ", manglish: "scooter & Vespa" },
  bike: { en: "kids bike", ml: "ബൈക്ക്", manglish: "bike" },
  toys: { en: "toys", ml: "ടോയ്സ്", manglish: "toys" },
  cycles: { en: "cycle", ml: "സൈക്കിൾ", manglish: "cycle" },
};

/**
 * ONE WhatsApp message listing the whole section (numbered, price + 2 key features each),
 * built only from catalogue data. The customer replies with a number to get that product's card.
 */
export function sectionListMessage(list: StoreProduct[], section: MainCategory, lang: "en" | "ml" | "manglish", max = 25): { text: string; ids: string[] } {
  const t = LIST_TEXT[lang];
  const shown = list.slice(0, max);
  const lines = [t.head(SECTION_NAME[section][lang], list.length), ""];
  shown.forEach((p, i) => {
    const feats = [
      ...p.specs.filter((s) => /batt|volt|motor|remote|age|speed|gear|wheel|size/i.test(s.label)).map((s) => s.value),
      ...p.highlights,
    ]
      .map((f) => f.replace(/\s+/g, " ").trim())
      .filter((f, j, a) => f && f.length <= 40 && a.indexOf(f) === j)
      .slice(0, 2);
    const age = p.ageRange && !feats.some((f) => /yr|year|age/i.test(f)) ? ` · ${p.ageRange}` : "";
    lines.push(`${i + 1}. *${p.name}* – ${rupees(p.price)}${p.stock <= 0 ? ` (${t.out})` : ""}`);
    if (feats.length || age) lines.push(`    ${feats.join(" · ")}${age}`.trimEnd());
  });
  if (list.length > shown.length) lines.push("", t.more(list.length - shown.length));
  lines.push("", t.foot);
  const text = lines.join("\n");
  return { text: text.length > 4000 ? `${text.slice(0, 3990)}…` : text, ids: shown.map((p) => p.id) };
}

/** "2", "1 and 3", "no 4", "3rd", "2,5" → [2] / [1,3] / [4] / [3] / [2,5]; anything else → null. */
export function numberPick(text: string, max: number): number[] | null {
  const t = text.toLowerCase().trim();
  if (!/^(?:(?:no\.?|number|num|#|model)\s*)?\d{1,2}(?:st|nd|rd|th)?(?:\s*(?:,|&|and|um|\+|\s)\s*(?:no\.?\s*)?\d{1,2}(?:st|nd|rd|th)?){0,3}\s*(?:venam|please|pls|kanikku|ayakku|details?|photo|nokkatte|ok)?\s*[.!?]*$/.test(t)) return null;
  const nums = [...t.matchAll(/\d{1,2}/g)].map((m) => Number(m[0])).filter((n) => n >= 1 && n <= max);
  return nums.length ? [...new Set(nums)].slice(0, 3) : null;
}

const CARD_FOOT = {
  en: "Which one do you like? Send its number and I'll help you with the rest.",
  ml: "ഏതാണ് ഇഷ്ടമായത്? അതിന്റെ നമ്പർ അയച്ചാൽ ബാക്കി കാര്യങ്ങൾ പറഞ്ഞുതരാം.",
  manglish: "Ethaanu ishtapettathu? Athinte number ayachaal baaki details paranju tharaam.",
} as const;

/** Intro + closing lines around the photo cards of a whole section (numbers match the card labels). */
export function sectionCardsText(list: StoreProduct[], section: MainCategory, lang: "en" | "ml" | "manglish", max: number) {
  const t = LIST_TEXT[lang];
  const shown = list.slice(0, max);
  const foot = [list.length > shown.length ? t.more(list.length - shown.length) : "", CARD_FOOT[lang]].filter(Boolean).join("\n");
  return { head: t.head(SECTION_NAME[section][lang], list.length), foot, ids: shown.map((p) => p.id) };
}

// ------------------------------------------------------------------ keyword → every product with that word in its title

/** Malayalam words customers type → the English word used in product titles. */
const TITLE_ML: [RegExp, string][] = [
  [/ജെ\s?സി\s?ബി|ജെസിബി/, "jcb"], [/എക്സ്കവേറ്റർ|എസ്കവേറ്റർ/, "excavator"], [/ബസ്/, "bus"], [/ട്രാക്ടർ/, "tractor"],
  [/ലോറി/, "lorry"], [/ട്രക്ക്/, "truck"], [/ഹെലികോപ്റ്റർ/, "helicopter"], [/ട്രെയിൻ/, "train"], [/ബുൾഡോസർ/, "bulldozer"],
  [/ക്രെയിൻ/, "crane"], [/പോലീസ്/, "police"], [/ആംബുലൻസ്/, "ambulance"], [/കുതിര/, "horse"], [/ഊഞ്ഞാൽ/, "swing"],
  [/ടെഡി/, "teddy"], [/പാവ/, "doll"], [/ബോൾ/, "ball"], [/ഡ്രോൺ/, "drone"], [/റിമോട്ട്/, "remote"], [/ബോട്ട്/, "boat"], [/വിമാനം/, "aeroplane"],
];
/** Words that mean the same product type (customer word → also match these in titles). */
const SYNONYMS: string[][] = [
  ["jcb", "excavator", "digger", "earthmover", "backhoe"],
  ["lorry", "truck", "tipper"],
  ["aeroplane", "airplane", "plane", "aircraft"],
  ["bulldozer", "dozer"],
  ["doll", "barbie"],
  ["teddy", "plush"],
];
const KW_STOP = new Set([
  "undo", "und", "unda", "undu", "ondo", "venam", "vende", "vendi", "ethra", "etra", "price", "rate", "kittumo", "kittum", "ano", "aano", "aanu",
  "the", "are", "there", "you", "have", "has", "show", "please", "pls", "plz", "details", "detail", "photo", "photos",
  "pic", "pics", "for", "son", "daughter", "with", "and", "your", "any", "want", "need", "looking", "nokkunnu",
  "ithu", "athu", "oru", "ente", "nte", "hello", "sir", "chettan", "chechi", "bro", "can", "get", "send", "ayakku", "ayakkamo",
]);

/** Search words of a customer message (Malayalam words mapped to English). */
export function keywordTokens(text: string): string[] {
  let t = text.toLowerCase();
  for (const [re, en] of TITLE_ML) if (re.test(t)) t = `${t.replace(re, " ")} ${en}`;
  const words = t.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 3);
  return [...new Set(words.filter((w) => !KW_STOP.has(w) && !STOP.has(w) && !BROAD.has(w) && !/^\d+$/.test(w)))];
}

const escapeRe = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Every product whose TITLE has the customer's word (e.g. "JCB" → all 3 JCB / excavator models).
 * Only for short messages (a product word, not a long question). In stock first, cheapest first.
 */
export function keywordProducts(products: StoreProduct[], text: string): { word: string; list: StoreProduct[] } | null {
  const tokens = keywordTokens(text);
  if (!tokens.length || tokens.length > 4 || text.length > 60) return null;
  let best: { word: string; list: StoreProduct[] } | null = null;
  for (const tok of tokens) {
    const group = SYNONYMS.find((g) => g.includes(tok)) ?? [tok];
    const re = new RegExp(`\\b(${group.map(escapeRe).join("|")})`, "i");
    const list = products.filter((p) => p.price > 0 && re.test(p.name));
    if (list.length && (!best || list.length < best.list.length)) best = { word: tok, list };
  }
  if (!best) return null;
  best.list.sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0) || a.price - b.price);
  return best;
}

/** Intro + closing lines around keyword cards ("JCB" → our 3 JCB models). */
export function keywordCardsText(list: StoreProduct[], word: string, lang: "en" | "ml" | "manglish", max: number) {
  const t = LIST_TEXT[lang];
  const shown = list.slice(0, max);
  const foot = [list.length > shown.length ? t.more(list.length - shown.length) : "", CARD_FOOT[lang]].filter(Boolean).join("\n");
  return { head: t.head(word.length <= 4 ? word.toUpperCase() : word, list.length), foot, ids: shown.map((p) => p.id) };
}
