/**
 * Store search: partial words, a few typos and related words ("cycle" finds bicycles,
 * "scooty" finds scooters, 24" = 24 inch). Pure functions, shared by the header
 * autocomplete (/api/search) and the shop results page.
 */

const SYNONYMS: Record<string, string[]> = {
  cycle: ["bicycle", "cycles"],
  bicycle: ["cycle"],
  bicycles: ["cycle"],
  cycles: ["cycle", "bicycle"],
  jeep: ["car", "jeeps"],
  jeeps: ["jeep", "car"],
  car: ["jeep", "cars"],
  cars: ["car", "jeep"],
  bike: ["bikes", "motorbike"],
  motorbike: ["bike"],
  scooty: ["scooter"],
  scooter: ["scooters", "scooty"],
  trike: ["tricycle"],
  tricycle: ["trike", "tricycles"],
  ebike: ["electric", "bike"],
  ecycle: ["electric", "cycle"],
  battery: ["electric"],
  electric: ["battery"],
  toy: ["toys"],
  toys: ["toy"],
  baby: ["infant", "toddler"],
  kids: ["kid", "children", "child"],
  kid: ["kids"],
  girls: ["girl"],
  boys: ["boy"],
  gear: ["gears", "geared"],
  gears: ["gear", "geared"],
  mtb: ["mountain"],
  mountain: ["mtb"],
};

const STOP = new Set(["a", "an", "the", "for", "and", "with", "of", "in", "to", "online", "buy", "price", "best"]);

/** Lower-case words; 24" / 24″ / 24-inch / 24inch → "24 inch". */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/(\d)\s*(?:"|″|''|”|-?\s*inches|-?\s*inch)/g, "$1 inch ")
    .replace(/[_\-/]+/g, " ")
    .replace(/[^\p{L}\p{N}\s.]/gu, " ")
    .replace(/(\D)\.|\.(\D)/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokens(s: string): string[] {
  return normalize(s).split(" ").filter((t) => t && !STOP.has(t));
}

/** Edit distance with adjacent swaps (Damerau-Levenshtein, optimal string alignment); stops early past `max`. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let rowMin = Infinity;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      rowMin = Math.min(rowMin, d[i][j]);
    }
    if (rowMin > max) return max + 1;
  }
  return d[a.length][b.length];
}

/** How well one query word matches one document word (0 = no match). */
export function wordMatch(q: string, w: string): number {
  if (q === w) return 1;
  const numeric = /^\d/.test(q);
  if (w.startsWith(q) && (q.length >= 2 || !numeric)) return numeric ? 0.8 : 0.85;
  if (numeric) return 0;
  if (q.length >= 3 && w.includes(q)) return 0.6;
  // Short words: one slip against a short whole word only ("jep" → "jeep", "cra" → "car").
  if (q.length === 3 && w.length <= 4 && editDistance(q, w, 1) <= 1) return 0.5;
  if (q.length >= 4) {
    const allowed = q.length >= 8 ? 2 : 1;
    // Typo in a whole word, or in the start of a longer word ("bicyc" → "bicycle").
    if (editDistance(q, w, allowed) <= allowed) return 0.55;
    if (w.length > q.length && editDistance(q, w.slice(0, q.length), allowed) <= allowed) return 0.45;
  }
  return 0;
}

/** Query word + its related words (singular/plural and the synonym list). */
export function expand(q: string): string[] {
  const out = new Set([q, ...(SYNONYMS[q] ?? [])]);
  if (q.length > 3 && q.endsWith("s")) out.add(q.slice(0, -1));
  if (q.length > 4 && q.endsWith("es")) out.add(q.slice(0, -2));
  return [...out];
}

export type SearchField = { text: string; weight: number };
export type SearchDoc = { fields: SearchField[] };
type Prepared = { words: { w: string; weight: number }[] };

export function prepare(doc: SearchDoc): Prepared {
  const words: { w: string; weight: number }[] = [];
  for (const f of doc.fields) for (const w of tokens(f.text)) words.push({ w, weight: f.weight });
  return { words };
}

/** Best match of one query word anywhere in the document (weight × closeness). */
function bestFor(q: string, doc: Prepared): number {
  let best = 0;
  for (const alt of expand(q)) {
    const synonym = alt === q ? 1 : 0.8;
    for (const { w, weight } of doc.words) {
      const m = wordMatch(alt, w);
      if (m) best = Math.max(best, m * weight * synonym);
    }
  }
  return best;
}

/**
 * Score a document for a query. `all` = every query word matched (normal results);
 * otherwise only some matched (used as "related" results when nothing matches fully).
 */
export function scoreDoc(query: string[], doc: Prepared): { score: number; all: boolean; matched: number } {
  let score = 0;
  let matched = 0;
  for (const q of query) {
    const s = bestFor(q, doc);
    if (s > 0) matched++;
    score += s;
  }
  return { score, all: query.length > 0 && matched === query.length, matched };
}

/** Rank items for a query. Full matches first; when there are none, the best partial ones. */
export function rank<T>(items: T[], query: string, toDoc: (t: T) => SearchDoc): { items: T[]; related: boolean } {
  const q = tokens(query);
  if (!q.length) return { items, related: false };
  const scored = items.map((t, i) => ({ t, i, ...scoreDoc(q, prepare(toDoc(t))) }));
  const full = scored.filter((s) => s.all).sort((a, b) => b.score - a.score || a.i - b.i);
  if (full.length) return { items: full.map((s) => s.t), related: false };
  const need = Math.max(1, Math.ceil(q.length / 2));
  const partial = scored.filter((s) => s.matched >= need && s.score >= 3).sort((a, b) => b.matched - a.matched || b.score - a.score);
  return { items: partial.map((s) => s.t), related: partial.length > 0 };
}

/** "Did you mean": each query word replaced by the closest known word (only when something changed). */
export function suggestQuery(query: string, vocabulary: Iterable<string>): string | null {
  const vocab = [...new Set(vocabulary)].filter((w) => w.length >= 3 && !/^\d+$/.test(w));
  let changed = false;
  const out = tokens(query).map((q) => {
    if (q.length < 4 || /^\d/.test(q) || vocab.includes(q)) return q;
    let best: string | null = null;
    let bestD = 3;
    for (const w of vocab) {
      const d = editDistance(q, w, 2);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    if (best && bestD <= (q.length >= 8 ? 2 : 1)) {
      changed = true;
      return best;
    }
    return q;
  });
  return changed ? out.join(" ") : null;
}

/** Search fields of a store product: name counts most, then category/brand, then SEO text, then description. */
export function productDoc(p: {
  name: string; sku: string; category: { name: string }; brand: { name: string } | null; variants: { name: string; sku: string }[];
  shortDescription: string; description: string[]; highlights: string[]; specs: { label: string; value: string }[];
  seoTitle: string | null; seoDescription: string | null; ageRange: string | null;
}, categoryNames: string[] = []): SearchDoc {
  return {
    fields: [
      { text: p.name, weight: 10 },
      { text: `${p.category.name} ${categoryNames.join(" ")}`, weight: 6 },
      { text: p.brand?.name ?? "", weight: 6 },
      { text: `${p.sku} ${p.variants.map((v) => `${v.name} ${v.sku}`).join(" ")}`, weight: 5 },
      { text: `${p.seoTitle ?? ""} ${p.seoDescription ?? ""} ${p.ageRange ?? ""}`, weight: 4 },
      { text: `${p.shortDescription} ${p.highlights.join(" ")} ${p.specs.map((s) => `${s.label} ${s.value}`).join(" ")}`, weight: 2.5 },
      { text: p.description.join(" "), weight: 1.5 },
    ],
  };
}
