import "server-only";
import { cacheLife } from "next/cache";
import { codPriceOk } from "@/features/orders/cod-rule";
import { isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";

/** Public checkout settings (display only; the database re-applies them when the order is placed). */
export type CheckoutSettings = { flatShipping: number; freeShippingAbove: number | null; codEnabled: boolean; codMinPrice: number | null; codMaxPrice: number | null; codMax: number | null; freeShippingPrepaid: boolean; codAdvance: number };

export async function getCheckoutSettings(): Promise<CheckoutSettings> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("store_settings")
    .select("key, value")
    .in("key", ["shipping.flat_rate", "shipping.free_shipping_threshold", "checkout.cod_enabled", "checkout.cod_min_price", "checkout.cod_max_price", "checkout.cod_max_order_value", "checkout.free_shipping_prepaid", "checkout.cod_advance", "checkout.cod_advance_enabled"]);
  const v = new Map(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  return {
    flatShipping: num(v.get("shipping.flat_rate")) ?? 0,
    freeShippingAbove: num(v.get("shipping.free_shipping_threshold")),
    codEnabled: v.get("checkout.cod_enabled") !== false,
    codMinPrice: num(v.get("checkout.cod_min_price")),
    codMaxPrice: num(v.get("checkout.cod_max_price")),
    freeShippingPrepaid: v.get("checkout.free_shipping_prepaid") === true,
    // Store-wide switch (0069): off = no COD advance anywhere.
    codAdvance: v.get("checkout.cod_advance_enabled") === false ? 0 : (num(v.get("checkout.cod_advance")) ?? 0),
    // Not public (RLS): null for customers, and the database enforces it anyway.
    codMax: num(v.get("checkout.cod_max_order_value")),
  };
}

/** Variants whose product or category has the COD advance switched off (0069): a cart with any of them pays no advance. */
export async function noAdvanceVariantIds(products: { id: string; category: { slug: string; path?: string[] }; variants: { id: string }[] }[]): Promise<string[]> {
  const supabase = await createClient();
  const [p, c] = await Promise.all([
    supabase.from("products").select("id").eq("cod_advance", false).limit(5000),
    supabase.from("categories").select("slug").eq("cod_advance", false).limit(1000),
  ]);
  const ids = new Set(p.error ? [] : ((p.data ?? []) as { id: string }[]).map((r) => r.id));
  const cats = new Set(c.error ? [] : ((c.data ?? []) as { slug: string }[]).map((r) => r.slug));
  if (!ids.size && !cats.size) return [];
  return products.filter((x) => ids.has(x.id) || (x.category.path ?? [x.category.slug]).some((s) => cats.has(s))).flatMap((x) => x.variants.map((v) => v.id));
}

/**
 * COD advance per variant (paise): the product's own amount (0073; 0 = none), else the store default
 * unless the product / category switched the advance off. A cart pays the highest once.
 */
export async function advanceByVariant(products: { id: string; category: { slug: string; path?: string[] }; variants: { id: string }[] }[], storeDefault: number): Promise<Record<string, number>> {
  const supabase = await createClient();
  const [own, off] = await Promise.all([
    supabase.from("products").select("id, cod_advance_amount").not("cod_advance_amount", "is", null).limit(5000),
    storeDefault ? noAdvanceVariantIds(products) : Promise.resolve([] as string[]),
  ]);
  const amt = new Map(own.error ? [] : ((own.data ?? []) as { id: string; cod_advance_amount: number }[]).map((r) => [r.id, Number(r.cod_advance_amount) || 0]));
  const offSet = new Set(off);
  return Object.fromEntries(products.flatMap((p) => p.variants.map((v) => [v.id, amt.has(p.id) ? amt.get(p.id)! : offSet.has(v.id) ? 0 : storeDefault])));
}

/** Variants that can't be paid by COD: category "No cash on delivery", or price outside the COD price range. */
export function codBlockedVariantIds(products: { noCod?: boolean; variants: { id: string; price: number }[] }[], rule: Pick<CheckoutSettings, "codMinPrice" | "codMaxPrice">) {
  return products.flatMap((p) => p.variants.filter((v) => p.noCod || !codPriceOk(v.price, rule)).map((v) => v.id));
}

export const shippingFor = (subtotal: number, s: CheckoutSettings) => (s.freeShippingAbove !== null && subtotal >= s.freeShippingAbove ? 0 : s.flatShipping);

export type PublicPriceSettings = { flatShipping: number; freeShippingAbove: number | null; freeShippingPrepaid: boolean; codEnabled: boolean; codMinPrice: number | null; codMaxPrice: number | null; codAdvance: number };

/** Delivery / COD settings for product pages (public, cached; checkout re-reads them). */
export async function getPublicPriceSettings(): Promise<PublicPriceSettings> {
  "use cache";
  cacheLife("minutes");
  const fallback = { flatShipping: 0, freeShippingAbove: null, freeShippingPrepaid: false, codEnabled: true, codMinPrice: null, codMaxPrice: null, codAdvance: 0 };
  if (!isSupabaseConfigured) return fallback;
  try {
    const { data } = await createPublicClient()
      .from("store_settings")
      .select("key, value")
      .in("key", ["shipping.flat_rate", "shipping.free_shipping_threshold", "checkout.cod_enabled", "checkout.cod_min_price", "checkout.cod_max_price", "checkout.free_shipping_prepaid", "checkout.cod_advance", "checkout.cod_advance_enabled"]);
    const v = new Map(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
    return {
      flatShipping: num(v.get("shipping.flat_rate")) ?? 0,
      freeShippingAbove: num(v.get("shipping.free_shipping_threshold")),
      freeShippingPrepaid: v.get("checkout.free_shipping_prepaid") === true,
      codEnabled: v.get("checkout.cod_enabled") !== false,
      codMinPrice: num(v.get("checkout.cod_min_price")),
      codMaxPrice: num(v.get("checkout.cod_max_price")),
      codAdvance: v.get("checkout.cod_advance_enabled") === false ? 0 : (num(v.get("checkout.cod_advance")) ?? 0),
    };
  } catch {
    return fallback;
  }
}
