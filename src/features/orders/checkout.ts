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
    .in("key", ["shipping.flat_rate", "shipping.free_shipping_threshold", "checkout.cod_enabled", "checkout.cod_min_price", "checkout.cod_max_price", "checkout.cod_max_order_value", "checkout.free_shipping_prepaid", "checkout.cod_advance"]);
  const v = new Map(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
  const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
  return {
    flatShipping: num(v.get("shipping.flat_rate")) ?? 0,
    freeShippingAbove: num(v.get("shipping.free_shipping_threshold")),
    codEnabled: v.get("checkout.cod_enabled") !== false,
    codMinPrice: num(v.get("checkout.cod_min_price")),
    codMaxPrice: num(v.get("checkout.cod_max_price")),
    freeShippingPrepaid: v.get("checkout.free_shipping_prepaid") === true,
    codAdvance: num(v.get("checkout.cod_advance")) ?? 0,
    // Not public (RLS): null for customers, and the database enforces it anyway.
    codMax: num(v.get("checkout.cod_max_order_value")),
  };
}

/** Variants that can't be paid by COD: category "No cash on delivery", or price outside the COD price range. */
export function codBlockedVariantIds(products: { noCod?: boolean; variants: { id: string; price: number }[] }[], rule: Pick<CheckoutSettings, "codMinPrice" | "codMaxPrice">) {
  return products.flatMap((p) => p.variants.filter((v) => p.noCod || !codPriceOk(v.price, rule)).map((v) => v.id));
}

export const shippingFor = (subtotal: number, s: CheckoutSettings) => (s.freeShippingAbove !== null && subtotal >= s.freeShippingAbove ? 0 : s.flatShipping);

export type PublicPriceSettings = { flatShipping: number; freeShippingAbove: number | null; freeShippingPrepaid: boolean; codEnabled: boolean; codMinPrice: number | null; codMaxPrice: number | null };

/** Delivery / COD settings for product pages (public, cached; checkout re-reads them). */
export async function getPublicPriceSettings(): Promise<PublicPriceSettings> {
  "use cache";
  cacheLife("minutes");
  const fallback = { flatShipping: 0, freeShippingAbove: null, freeShippingPrepaid: false, codEnabled: true, codMinPrice: null, codMaxPrice: null };
  if (!isSupabaseConfigured) return fallback;
  try {
    const { data } = await createPublicClient()
      .from("store_settings")
      .select("key, value")
      .in("key", ["shipping.flat_rate", "shipping.free_shipping_threshold", "checkout.cod_enabled", "checkout.cod_min_price", "checkout.cod_max_price", "checkout.free_shipping_prepaid", "checkout.cod_advance"]);
    const v = new Map(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
    return {
      flatShipping: num(v.get("shipping.flat_rate")) ?? 0,
      freeShippingAbove: num(v.get("shipping.free_shipping_threshold")),
      freeShippingPrepaid: v.get("checkout.free_shipping_prepaid") === true,
      codEnabled: v.get("checkout.cod_enabled") !== false,
      codMinPrice: num(v.get("checkout.cod_min_price")),
      codMaxPrice: num(v.get("checkout.cod_max_price")),
    };
  } catch {
    return fallback;
  }
}
