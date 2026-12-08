import { z } from "zod";
import { formatPaise } from "@/lib/format";

/**
 * WhatsApp product message, built ONLY from catalogue data (never from the AI's words):
 *   [product image]  Name / Features / MRP / Offer price / optional link.
 */

export const productCardConfig = z.object({
  /** image = photo only; image_details = photo + details; image_details_link = also the product link. */
  mode: z.enum(["image", "image_details", "image_details_link"]).default("image_details"),
  features: z.number().int().min(0).max(6).default(4),
  show_mrp: z.boolean().default(true),
  show_price: z.boolean().default(true),
  show_link: z.boolean().default(false),
  show_stock: z.boolean().default(true),
  /** Spec labels to prefer for the feature lines (e.g. Battery, Age, Weight capacity). */
  feature_labels: z.array(z.string().trim().max(40)).max(8).default([]),
  header: z.string().trim().max(200).default(""),
  footer: z.string().trim().max(300).default(""),
});
export type ProductCardConfig = z.infer<typeof productCardConfig>;
export const parseCardConfig = (raw: unknown): ProductCardConfig => {
  const r = productCardConfig.safeParse(raw ?? {});
  return r.success ? r.data : productCardConfig.parse({});
};

export type CardProduct = {
  name: string;
  slug: string;
  mrp: number;
  price: number;
  stock: number;
  highlights: string[];
  specs: { label: string; value: string }[];
  ageRange: string | null;
  images: { src: string }[];
  /** Instagram reel / YouTube link (sent as 🎥 line). */
  videoLink?: string | null;
};

/** 3–4 feature lines: preferred spec labels first, then highlights, then other specs. */
export function pickFeatures(p: CardProduct, count: number, preferred: string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (s: string) => {
    const t = s.replace(/\s+/g, " ").trim();
    const k = t.toLowerCase();
    // Warranty is told only when a customer asks, never on a card.
    if (t && !/warrant|guarant|വാറന്റി|ഗ്യാരന്റി/i.test(t) && !seen.has(k) && out.length < count) {
      seen.add(k);
      out.push(t.length > 90 ? `${t.slice(0, 87)}…` : t);
    }
  };
  for (const label of preferred) {
    const s = p.specs.find((x) => x.label.toLowerCase().includes(label.toLowerCase()));
    if (s) push(`${s.label}: ${s.value}`);
  }
  if (p.ageRange && preferred.some((l) => /age/i.test(l))) push(`Age: ${p.ageRange}`);
  for (const h of p.highlights) push(h);
  for (const s of p.specs) push(`${s.label}: ${s.value}`);
  if (p.ageRange) push(`Age: ${p.ageRange}`);
  return out;
}

const FEATURE_EMOJI: [RegExp, string][] = [
  [/motor|gear|engine/i, "⚙️"],
  [/light|led|lamp/i, "💡"],
  [/music|bluetooth|mp3|speaker|sound|usb/i, "🎵"],
  [/tyre|tire|wheel|stepney/i, "🛞"],
  [/capacity|weight|kg|load/i, "💪"],
  [/battery|charg|volt|\d+\s*v\b/i, "🔋"],
  [/remote|control/i, "🎮"],
  [/age|years|yrs/i, "👶"],
  [/seat|belt/i, "💺"],
  [/speed|km/i, "⚡"],
];
const featureEmoji = (f: string) => FEATURE_EMOJI.find(([re]) => re.test(f))?.[1] ?? "✅";
const nameEmoji = (name: string) =>
  /scoot|vespa/i.test(name) ? "🛵" : /bike|moto/i.test(name) ? "🏍️" : /cycle|bicycle/i.test(name) ? "🚲" : /car|jeep|thar|suv|truck/i.test(name) ? "🚙" : "🧸";

export function buildCaption(p: CardProduct, cfg: ProductCardConfig, siteUrl: string, label?: string): string {
  const title = `${nameEmoji(p.name)} *${p.name.toUpperCase()}*`;
  if (cfg.mode === "image") return label ? `${label}\n${title}` : title;
  const lines: string[] = [];
  if (cfg.header) lines.push(cfg.header);
  if (label) lines.push(label);
  lines.push(title);
  // Key features only, kept short (max 4 × ~28 chars).
  const features = pickFeatures(p, Math.min(cfg.features, 4), cfg.feature_labels).map((f) => `${featureEmoji(f)} ${f.length > 28 ? `${f.slice(0, 27).trim()}…` : f}`);
  if (features.length) {
    lines.push("");
    // Short features two per line, long ones alone.
    for (let i = 0; i < features.length; i++) {
      const a = features[i];
      const b = features[i + 1];
      if (b && a.length + b.length <= 44) {
        lines.push(`${a} | ${b}`);
        i++;
      } else lines.push(a);
    }
  }
  const prices: string[] = [];
  if (cfg.show_mrp && p.mrp > p.price) prices.push(`💰 MRP: ~${formatPaise(p.mrp)}~`);
  if (cfg.show_price) prices.push(`🔥 ${cfg.show_mrp && p.mrp > p.price ? "Offer" : "Price"}: *${formatPaise(p.price)}*`);
  if (prices.length) lines.push("", ...prices);
  if (cfg.show_stock && p.stock <= 3) lines.push(p.stock <= 0 ? "Currently out of stock" : `Only ${p.stock} left`);
  if (p.videoLink) lines.push("", "🎥", p.videoLink);
  if (cfg.mode === "image_details_link" && cfg.show_link) lines.push("", `${siteUrl.replace(/\/$/, "")}/products/${p.slug}`);
  lines.push("", cfg.footer || "KING DAY");
  const text = lines.join("\n");
  return text.length > 1024 ? `${text.slice(0, 1020)}…` : text;
}

/** Fills {name}, {product}, {price}, {order} placeholders in automation texts. */
export function fillPlaceholders(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? values[k] : m));
}

/** Placeholder values in the order they appear (= Meta template body parameters {{1}}, {{2}}…). */
export function placeholderParams(text: string, values: Record<string, string>): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((m) => values[m[1]] ?? "-");
}
