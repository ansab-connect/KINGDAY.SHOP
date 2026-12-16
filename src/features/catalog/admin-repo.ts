import "server-only";
import { createClient } from "@/lib/supabase/server";
import { publicStorageUrl } from "@/lib/storage";

/**
 * Admin catalogue reads. Uses the signed-in user's session, so RLS decides what
 * is visible (staff see drafts and inactive items; nobody else reaches these pages).
 * Callers must already have passed <StaffOnly> / assertStaff().
 */

export type AdminCategory = {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  description: string | null;
  image_path: string | null;
  sort_order: number;
  is_active: boolean;
  variants_as_products?: boolean;
  no_cod?: boolean;
  cod_advance?: boolean;
  free_delivery?: boolean;
  also_show_in?: string[];
  seo_title: string | null;
  seo_description: string | null;
  product_count: number;
};

export type AdminBrand = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  logo_path: string | null;
  logo_url: string | null;
  is_active: boolean;
  product_count: number;
};

export type AdminVariant = {
  id: string;
  sku: string;
  name: string;
  options: Record<string, string>;
  option1: string | null;
  option2: string | null;
  specs: { name: string; value: string }[];
  mrp: number;
  price: number;
  weight_grams: number | null;
  is_default: boolean;
  is_active: boolean;
  on_hand: number;
  reserved: number;
  /** Category this variant is listed in with its own price. */
  category_id: string | null;
};

export type AdminProductImage = { id: string; storage_path: string; url: string | null; alt: string; position: number; variant_id: string | null };

export type AdminProduct = {
  id: string;
  name: string;
  slug: string;
  category_id: string;
  /** Other categories the product also shows in. */
  extra_category_ids: string[];
  brand_id: string | null;
  short_description: string | null;
  description: string | null;
  highlights: string[];
  age_range: string | null;
  video_path: string | null;
  video_url: string | null;
  /** Instagram reel / YouTube link. */
  video_link: string | null;
  status: "draft" | "active" | "archived";
  is_featured: boolean;
  seo_title: string | null;
  seo_description: string | null;
  gst_rate: number | null;
  hsn_code: string | null;
  option1_name: string | null;
  option2_name: string | null;
  /** Ordered variant types; the first is the main type. */
  variant_types: string[];
  prepaid_discount_pct: number;
  cod_discount_pct: number;
  /** Bajaj Finserv EMI shown on the product page (default on). */
  bajaj_emi: boolean;
  /** Homepage Bestsellers section (migration 20261210018000). */
  is_bestseller: boolean;
  cod_allowed: boolean;
  cod_advance: boolean;
  cod_advance_amount: number | null;
  /** Extra charge for cash on delivery (paise, 0 = none; migration 20261209016000). */
  cod_fee: number;
  /** Box for courier bookings (0075): cm / kg; null = not set. */
  pkg_length_cm: number | null;
  pkg_width_cm: number | null;
  pkg_height_cm: number | null;
  pkg_weight_kg: number | null;
  pkg_type: string | null;
  partner_price: number | null;
  variants: AdminVariant[];
  attributes: { name: string; value: string }[];
  images: AdminProductImage[];
};

export type AdminProductRow = {
  id: string;
  name: string;
  slug: string;
  status: "draft" | "active" | "archived";
  is_featured: boolean;
  category: string | null;
  brand: string | null;
  sku: string | null;
  variant_count: number;
  mrp: number | null;
  price: number | null;
  stock: number;
  image_url: string | null;
  updated_at: string;
};

function fail(context: string, error: { message: string } | null): never {
  throw new Error(`${context}: ${error?.message ?? "unknown error"}`);
}

export async function listCategories(): Promise<AdminCategory[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, slug, parent_id, description, image_path, sort_order, is_active, variants_as_products, no_cod, cod_advance, free_delivery, also_show_in, seo_title, seo_description, products!category_id(count)")
    .order("sort_order")
    .order("name");
  if (error) fail("Loading categories", error);
  return (data ?? []).map((c) => ({
    ...c,
    product_count: (c.products as unknown as { count: number }[])?.[0]?.count ?? 0,
  })) as AdminCategory[];
}

/** Reusable variant type names (Size, Colour, …) for the product editor. */
export async function listVariantOptionTypes(): Promise<string[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("variant_option_types").select("name, position").order("position").order("name");
  return ((data ?? []) as { name: string }[]).map((t) => t.name);
}

export async function listBrands(): Promise<AdminBrand[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("brands")
    .select("id, name, slug, description, logo_path, is_active, products(count)")
    .order("name");
  if (error) fail("Loading brands", error);
  return (data ?? []).map((b) => ({
    ...b,
    logo_url: publicStorageUrl("brand-logos", b.logo_path as string | null),
    product_count: (b.products as unknown as { count: number }[])?.[0]?.count ?? 0,
  })) as AdminBrand[];
}

export async function listProducts(
  filters: { q?: string; status?: string; categoryIds?: string[]; brandIds?: string[] } = {},
): Promise<AdminProductRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("products")
    .select(
      `id, name, slug, status, is_featured, updated_at,
       category:categories!category_id(name), brand:brands(name),
       product_variants(sku, mrp, price, is_default, is_active, inventory(on_hand, reserved)),
       product_images(storage_path, position)`,
    )
    .order("updated_at", { ascending: false })
    .limit(200);
  if (filters.status && ["draft", "active", "archived"].includes(filters.status)) query = query.eq("status", filters.status);
  if (filters.categoryIds?.length) query = query.in("category_id", filters.categoryIds);
  if (filters.brandIds?.length) query = query.in("brand_id", filters.brandIds);
  if (filters.q) {
    const q = filters.q.replace(/[%_,()]/g, " ").trim().slice(0, 80);
    if (q) query = query.ilike("name", `%${q}%`);
  }
  const { data, error } = await query;
  if (error) fail("Loading products", error);

  type Raw = {
    id: string; name: string; slug: string; status: AdminProductRow["status"]; is_featured: boolean; updated_at: string;
    category: { name: string } | null; brand: { name: string } | null;
    product_variants: { sku: string; mrp: number; price: number; is_default: boolean; is_active: boolean; inventory: { on_hand: number; reserved: number } | null }[];
    product_images: { storage_path: string; position: number }[];
  };
  return ((data ?? []) as unknown as Raw[]).map((p) => {
    const active = p.product_variants.filter((v) => v.is_active);
    const def = p.product_variants.find((v) => v.is_default) ?? active[0] ?? p.product_variants[0];
    const firstImage = [...p.product_images].sort((a, b) => a.position - b.position)[0];
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      status: p.status,
      is_featured: p.is_featured,
      category: p.category?.name ?? null,
      brand: p.brand?.name ?? null,
      sku: def?.sku ?? null,
      variant_count: active.length,
      mrp: def?.mrp ?? null,
      price: def?.price ?? null,
      stock: active.reduce((s, v) => s + Math.max(0, (v.inventory?.on_hand ?? 0) - (v.inventory?.reserved ?? 0)), 0),
      image_url: publicStorageUrl("product-images", firstImage?.storage_path),
      updated_at: p.updated_at,
    };
  });
}

export async function getProductForEdit(id: string): Promise<AdminProduct | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("products")
    .select(
      `id, name, slug, category_id, brand_id, short_description, description, highlights, age_range, video_path,
       status, is_featured, seo_title, seo_description, gst_rate, hsn_code, option1_name, option2_name, variant_types, prepaid_discount_pct, cod_discount_pct, video_link,
       product_variants(id, sku, name, options, option1, option2, specs, mrp, price, weight_grams, is_default, is_active, position, inventory(on_hand, reserved)),
       product_attributes(name, value, position),
       product_images(id, storage_path, alt, position, variant_id)`,
    )
    .eq("id", id)
    .maybeSingle();
  if (error) fail("Loading product", error);
  if (!data) return null;
  // Missing table (database update 0037 not applied yet) just means no extra categories.
  const { data: extraRows } = await supabase.from("product_categories").select("category_id, variant_id").eq("product_id", id);
  const catRows = (extraRows ?? []) as { category_id: string; variant_id: string | null }[];
  // Bajaj EMI switch (0058); before that update it is always on.
  const { data: emiRow, error: emiErr } = await supabase.from("products").select("bajaj_emi").eq("id", id).maybeSingle();
  const bajajEmi = emiErr ? true : (emiRow as { bajaj_emi?: boolean } | null)?.bajaj_emi !== false;
  // Cash on delivery switch (0059); before that update it is always on.
  const { data: codRow, error: codErr } = await supabase.from("products").select("cod_allowed").eq("id", id).maybeSingle();
  const codAllowed = codErr ? true : (codRow as { cod_allowed?: boolean } | null)?.cod_allowed !== false;
  const { data: advRow } = await supabase.from("products").select("cod_advance").eq("id", id).maybeSingle();
  const codAdvance = (advRow as { cod_advance?: boolean } | null)?.cod_advance !== false;
  const { data: advAmtRow } = await supabase.from("products").select("cod_advance_amount").eq("id", id).maybeSingle();
  const codAdvanceAmount = (advAmtRow as { cod_advance_amount?: number | null } | null)?.cod_advance_amount ?? null;
  // Bestseller switch (migration 20261210018000); before that update it is off.
  const { data: bestRow, error: bestErr } = await supabase.from("products").select("is_bestseller").eq("id", id).maybeSingle();
  const isBestseller = bestErr ? false : (bestRow as { is_bestseller?: boolean } | null)?.is_bestseller === true;
  // COD charge (migration 20261209016000); before that update there is none.
  const { data: feeRow, error: feeErr } = await supabase.from("products").select("cod_fee").eq("id", id).maybeSingle();
  const codFee = feeErr ? 0 : Number((feeRow as { cod_fee?: number } | null)?.cod_fee) || 0;
  // Box size / weight for courier bookings (0075).
  const { data: pkgRow } = await supabase.from("products").select("pkg_length_cm, pkg_width_cm, pkg_height_cm, pkg_weight_kg, pkg_type").eq("id", id).maybeSingle();
  const pkg = (pkgRow ?? {}) as Record<string, number | string | null | undefined>;
  const pkgNum = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  // Partner Store price (0068).
  const { data: ppRow } = await supabase.from("products").select("partner_price").eq("id", id).maybeSingle();
  const partnerPrice = (ppRow as { partner_price?: number | null } | null)?.partner_price ?? null;
  const variantCategory = new Map(catRows.filter((r) => r.variant_id).map((r) => [r.variant_id!, r.category_id]));

  type RawVariant = Omit<AdminVariant, "on_hand" | "reserved" | "category_id"> & { position: number; inventory: { on_hand: number; reserved: number } | null };
  const d = data as unknown as Omit<AdminProduct, "variants" | "attributes" | "images" | "video_url" | "extra_category_ids"> & {
    product_variants: RawVariant[];
    product_attributes: { name: string; value: string; position: number }[];
    product_images: { id: string; storage_path: string; alt: string; position: number; variant_id: string | null }[];
  };

  return {
    ...d,
    extra_category_ids: catRows.filter((r) => !r.variant_id && r.category_id !== d.category_id).map((r) => r.category_id),
    prepaid_discount_pct: Number(d.prepaid_discount_pct) || 0,
    bajaj_emi: bajajEmi,
    cod_allowed: codAllowed,
    cod_advance: codAdvance,
    cod_advance_amount: codAdvanceAmount,
    cod_fee: codFee,
    partner_price: partnerPrice,
    pkg_length_cm: pkgNum(pkg.pkg_length_cm),
    pkg_width_cm: pkgNum(pkg.pkg_width_cm),
    pkg_height_cm: pkgNum(pkg.pkg_height_cm),
    pkg_weight_kg: pkgNum(pkg.pkg_weight_kg),
    pkg_type: typeof pkg.pkg_type === "string" ? pkg.pkg_type : null,
    is_bestseller: isBestseller,
    gst_rate: d.gst_rate === null || d.gst_rate === undefined ? null : Number(d.gst_rate),
    cod_discount_pct: Number(d.cod_discount_pct) || 0,
    video_url: publicStorageUrl("product-videos", d.video_path),
    variants: [...d.product_variants]
      .sort((a, b) => a.position - b.position)
      .map((raw) => {
        const { inventory, ...rest } = raw;
        const v: AdminVariant & { position?: number } = { ...rest, on_hand: inventory?.on_hand ?? 0, reserved: inventory?.reserved ?? 0, category_id: variantCategory.get(rest.id) ?? null };
        delete v.position;
        return v;
      }),
    attributes: [...d.product_attributes].sort((a, b) => a.position - b.position).map(({ name, value }) => ({ name, value })),
    images: [...d.product_images]
      .sort((a, b) => a.position - b.position)
      .map((i) => ({ ...i, url: publicStorageUrl("product-images", i.storage_path) })),
  };
}

export async function getCategory(id: string): Promise<AdminCategory | null> {
  const all = await listCategories();
  return all.find((c) => c.id === id) ?? null;
}

export async function getBrand(id: string): Promise<AdminBrand | null> {
  const all = await listBrands();
  return all.find((b) => b.id === id) ?? null;
}
