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
};

/** 3–4 feature lines: preferred spec labels first, then highlights, then other specs. */
export function pickFeatures(p: CardProduct, count: number, preferred: string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (s: string) => {
    const t = s.replace(/\s+/g, " ").trim();
    const k = t.toLowerCase();
    if (t && !seen.has(k) && out.length < count) {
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

export function buildCaption(p: CardProduct, cfg: ProductCardConfig, siteUrl: string, label?: string): string {
  if (cfg.mode === "image") return label ? `${label}\n*${p.name}*` : `*${p.name}*`;
  const lines: string[] = [];
  if (cfg.header) lines.push(cfg.header);
  if (label) lines.push(label);
  lines.push(`*${p.name}*`);
  const features = pickFeatures(p, cfg.features, cfg.feature_labels);
  if (features.length) {
    lines.push("", "Features:");
    for (const f of features) lines.push(`• ${f}`);
  }
  const prices: string[] = [];
  if (cfg.show_mrp && p.mrp > p.price) prices.push(`MRP: ~${formatPaise(p.mrp)}~`);
  if (cfg.show_price) prices.push(`${cfg.show_mrp && p.mrp > p.price ? "Offer Price" : "Price"}: *${formatPaise(p.price)}*`);
  if (prices.length) lines.push("", ...prices);
  if (cfg.show_stock) lines.push(p.stock <= 0 ? "Currently out of stock" : p.stock <= 3 ? `Only ${p.stock} left` : "In stock");
  if (cfg.mode === "image_details_link" && cfg.show_link) lines.push("", `${siteUrl.replace(/\/$/, "")}/products/${p.slug}`);
  if (cfg.footer) lines.push("", cfg.footer);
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
