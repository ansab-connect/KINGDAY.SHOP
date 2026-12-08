import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { isSupabaseConfigured } from "@/lib/env";
import { discountPercent } from "@/lib/format";
import { CATALOG_TAG } from "./cache-tags";
import { previewSnapshot } from "./preview-catalog";
import { productDoc, rank, suggestQuery, tokens } from "./search";
import { loadSupabaseCatalog } from "./supabase-catalog";
import { productCategorySlugs, productForCategory, SORT_OPTIONS, type CatalogSnapshot, type ProductFilters, type SortOption, type StoreProduct } from "./types";

/**
 * Storefront catalogue queries.
 *
 * The catalogue is loaded once into a cached snapshot (Supabase when configured,
 * otherwise the preview catalogue) tagged "catalog". Admin saves call
 * updateTag("catalog"), so the store refreshes immediately after a change.
 * Filtering happens in memory, which is fast for a catalogue of hundreds of products;
 * move it into SQL if the catalogue grows into the thousands.
 * Prices shown here are for display only: checkout re-reads them in the database.
 */

export const PAGE_SIZE = 12;

async function getCatalog(): Promise<CatalogSnapshot> {
  // Shared ("remote") cache: on Vercel each server instance has its own memory, so plain
  // "use cache" re-downloaded the whole catalogue from Supabase on every cold instance and
  // page refresh (8,700+ times a month). The shared copy is fetched about once an hour.
  "use cache: remote";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  return isSupabaseConfigured ? loadSupabaseCatalog() : previewSnapshot;
}

function splitVariants(p: StoreProduct): StoreProduct[] {
  return p.variants.map((v) => {
    const label = Object.values(v.values ?? {}).filter(Boolean).join(" · ") || v.colour || v.name;
    return {
      ...p,
      name: label && !/^default$/i.test(label) ? `${p.name} - ${label}` : p.name,
      sku: v.sku,
      mrp: v.mrp,
      price: v.price,
      stock: v.stock,
      defaultVariantId: v.id,
      images: v.images.length ? v.images : p.images,
      listedVariantId: v.id,
    };
  });
}

const discountOf = (p: StoreProduct) => discountPercent(p.mrp, p.price);

function sortProducts(list: StoreProduct[], sort: SortOption): StoreProduct[] {
  const out = [...list];
  switch (sort) {
    case "newest":
      return out.sort((a, b) => b.addedRank - a.addedRank);
    case "price-asc":
      return out.sort((a, b) => a.price - b.price);
    case "price-desc":
      return out.sort((a, b) => b.price - a.price);
    case "discount":
      return out.sort((a, b) => discountOf(b) - discountOf(a));
    case "rating":
      return out.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
    default:
      return out.sort(
        (a, b) =>
          Number(b.isFeatured) - Number(a.isFeatured) ||
          Number(b.isBestseller) - Number(a.isBestseller) ||
          b.addedRank - a.addedRank,
      );
  }
}

/**
 * Default ("Featured") browsing order: every model is seen early instead of page 1 being
 * one category or one model in five colours. Within each group, a product's first card
 * comes before its other colours; with `acrossCategories`, top-level categories take turns.
 */
export function mixForBrowsing(list: StoreProduct[], acrossCategories: boolean): StoreProduct[] {
  const modelsFirst = (items: StoreProduct[]) => {
    const seen = new Set<string>();
    const first: StoreProduct[] = [];
    const rest: StoreProduct[] = [];
    for (const p of items) {
      (seen.has(p.id) ? rest : first).push(p);
      seen.add(p.id);
    }
    return [...first, ...rest];
  };
  if (!acrossCategories) return modelsFirst(list);
  const groups = new Map<string, StoreProduct[]>();
  for (const p of list) {
    const top = p.category.path?.[0] ?? p.category.parentSlug ?? p.category.slug;
    groups.set(top, [...(groups.get(top) ?? []), p]);
  }
  const queues = [...groups.values()].map(modelsFirst);
  const out: StoreProduct[] = [];
  for (let i = 0; out.length < list.length; i++) for (const q of queues) if (q[i]) out.push(q[i]);
  return out;
}

/** In this category or any category inside it (any depth). */
const inCategory = (p: StoreProduct, slug: string) => productCategorySlugs(p).includes(slug);

export async function getProducts(filters: ProductFilters = {}) {
  const { products: all, categories } = await getCatalog();
  const q = filters.q?.trim().toLowerCase();
  // In a category, a product whose variant belongs there is listed with that variant's price.
  const pathBySlug = new Map(categories.map((c) => [c.slug, c.path]));
  const inCat = filters.category ? all.map((p) => productForCategory(p, filters.category!, (s) => pathBySlug.get(s))) : all;
  // Category setting "variants as separate products": one card per variant (e.g. each jeep colour).
  const split = new Set(categories.filter((c) => c.variantsAsProducts).map((c) => c.slug));
  const products = split.size ? inCat.flatMap((p) => (!p.listedVariantId && p.variants.length > 1 && (p.category.path ?? [p.category.slug]).some((s) => split.has(s)) ? splitVariants(p) : [p])) : inCat;
  const filtered = products.filter((p) => {
    if (filters.category && !inCategory(p, filters.category)) return false;
    if (filters.brands?.length && !(p.brand && filters.brands.includes(p.brand.slug))) return false;
    if (filters.minPrice !== undefined && p.price < filters.minPrice * 100) return false;
    if (filters.maxPrice !== undefined && p.price > filters.maxPrice * 100) return false;
    if (filters.inStock && p.stock <= 0) return false;
    if (filters.onOffer && discountOf(p) < 15) return false;
    return true;
  });
  // Search: partial words, typos and related words; best matches first (see features/catalog/search).
  let related = false;
  let suggestion: string | null = null;
  let matched = filtered;
  if (q) {
    const nameBySlug = new Map(categories.map((c) => [c.slug, c.name]));
    const r = rank(filtered, q, (p) => productDoc(p, [...(p.category.path ?? []), ...(p.alsoIn ?? [])].map((s) => nameBySlug.get(s) ?? "")));
    matched = r.items;
    related = r.related;
    if (!matched.length || related) suggestion = suggestQuery(q, searchVocabulary(all, categories));
  }
  const sortKey = filters.sort ?? "featured";
  const sorted = q && sortKey === "featured" ? matched : sortKey === "featured" ? mixForBrowsing(sortProducts(matched, "featured"), !filters.category) : sortProducts(matched, sortKey);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(Math.max(1, filters.page ?? 1), pageCount);
  return { items: sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), total: sorted.length, page, pageCount, related, suggestion };
}

/** Words customers may mean (product, category and brand names) for "Did you mean". */
export function searchVocabulary(products: StoreProduct[], categories: { name: string }[]): string[] {
  const words = new Set<string>();
  for (const t of [...products.map((p) => `${p.name} ${p.brand?.name ?? ""}`), ...categories.map((c) => c.name)]) for (const w of tokens(t)) words.add(w);
  return [...words];
}

export async function getAllProducts() {
  return (await getCatalog()).products;
}

export async function getProductBySlug(slug: string) {
  return (await getCatalog()).products.find((p) => p.slug === slug) ?? null;
}

export async function getBestsellers(limit = 8) {
  const { products } = await getCatalog();
  const best = products.filter((p) => p.isBestseller);
  const list = best.length ? best : products.filter((p) => p.isFeatured);
  return (list.length ? list : products).slice(0, limit);
}

export async function getNewArrivals(limit = 8) {
  const { products } = await getCatalog();
  return sortProducts(products.filter((p) => p.isNew), "newest").slice(0, limit);
}

export async function getOfferProducts(limit = 8) {
  const { products } = await getCatalog();
  return sortProducts(products.filter((p) => discountOf(p) >= 15), "discount").slice(0, limit);
}

export async function getRelatedProducts(product: StoreProduct, limit = 4) {
  const { products } = await getCatalog();
  const same = products.filter((p) => p.id !== product.id && p.category.slug === product.category.slug);
  const others = products.filter((p) => p.id !== product.id && p.category.slug !== product.category.slug);
  return [...same, ...others].slice(0, limit);
}

/** Top-level categories (for navigation and listings). */
export async function getCategories() {
  return (await getCatalog()).categories.filter((c) => !c.parentSlug);
}

export async function getCategoryBySlug(slug: string) {
  return (await getCatalog()).categories.find((c) => c.slug === slug) ?? null;
}

/** The category and the ones above it, top level first (for breadcrumbs). */
export async function getCategoryTrail(slug: string) {
  const cats = (await getCatalog()).categories;
  const bySlug = new Map(cats.map((c) => [c.slug, c]));
  return (bySlug.get(slug)?.path ?? [slug]).map((s) => bySlug.get(s)).filter((c): c is NonNullable<typeof c> => Boolean(c));
}

export async function getSubcategories(parentSlug: string) {
  return (await getCatalog()).categories.filter((c) => c.parentSlug === parentSlug);
}

export async function getAllCategories() {
  return (await getCatalog()).categories;
}

export async function getBrands() {
  return (await getCatalog()).brands;
}

export async function getReviewsForProduct(slug: string) {
  return (await getCatalog()).reviews.filter((r) => r.productSlug === slug).slice(0, 12);
}

export async function getFeaturedReviews(limit = 3) {
  const { reviews } = await getCatalog();
  const seen = new Set<string>();
  // One five-star review per product, newest first.
  return reviews
    .filter((r) => r.rating === 5 && r.body && !seen.has(r.productSlug) && seen.add(r.productSlug))
    .slice(0, limit);
}

export async function getCatalogSource() {
  return (await getCatalog()).source;
}

export async function getPriceBounds() {
  const { products } = await getCatalog();
  if (!products.length) return { min: 0, max: 0 };
  const prices = products.map((p) => p.price / 100);
  return { min: Math.floor(Math.min(...prices)), max: Math.ceil(Math.max(...prices)) };
}

/** Parse untrusted URL search params into validated filters. */
export function parseFilters(params: Record<string, string | string[] | undefined>): ProductFilters {
  const one = (k: string) => {
    const v = params[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const many = (k: string) => {
    const v = params[k];
    return (Array.isArray(v) ? v : v ? [v] : []).filter((s) => /^[a-z0-9-]{1,60}$/.test(s));
  };
  const num = (k: string) => {
    const raw = one(k);
    if (raw === undefined || raw === "") return undefined;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
  };
  const sortRaw = one("sort");
  const sort = SORT_OPTIONS.some((o) => o.value === sortRaw) ? (sortRaw as SortOption) : "featured";
  const category = one("category");
  return {
    q: one("q")?.slice(0, 80),
    category: category && /^[a-z0-9-]{1,60}$/.test(category) ? category : undefined,
    brands: many("brand"),
    minPrice: num("min"),
    maxPrice: num("max"),
    inStock: one("stock") === "1",
    onOffer: one("offer") === "1",
    sort,
    page: num("page") ?? 1,
  };
}

export type ProductExtras = { warranties: { id: string; label: string }[]; size: string | null; variantSizes: Record<string, string> };

/** Warranty lines and cycle size for the product page (cached with the catalogue). */
export async function getProductExtras(productId: string): Promise<ProductExtras> {
  "use cache";
  cacheTag(CATALOG_TAG);
  cacheLife("hours");
  const empty: ProductExtras = { warranties: [], size: null, variantSizes: {} };
  if (!isSupabaseConfigured || !/^[0-9a-f-]{36}$/.test(productId)) return empty;
  const { createPublicClient } = await import("@/lib/supabase/public");
  const { data } = await createPublicClient().rpc("product_display_extras", { p_product: productId });
  return (data as ProductExtras | null) ?? empty;
}
