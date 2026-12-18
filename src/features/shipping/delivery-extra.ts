import "server-only";
import { cacheLife } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { delhiveryMissing, shippingCharge } from "./delhivery";
import { listPickups } from "./delhivery-pickups";
import { chargeableGrams, combineBox, type DelhiveryLine } from "./delhivery-payload";
import { extraAbove, STORE_PAID_DELIVERY } from "./delivery-extra-rule";

type Item = { variantId: string; quantity: number };

/** Delhivery rate in paise (cached a few hours per route/weight: the API allows 40 calls a minute). */
async function rate(grams: number, originPin: string, destPin: string, cod: boolean, codRupees: number): Promise<number | null> {
  "use cache";
  cacheLife("hours");
  const r = await shippingCharge({ mode: "Surface", grams, originPin, destPin, cod, codAmount: codRupees });
  return "error" in r ? null : Math.round(r.total * 100);
}

/**
 * Extra delivery charge the customer pays: Delhivery's rate for this cart and PIN, minus the
 * ₹200 the store pays. 0 when Delhivery isn't set up, a product has no box size, or the rate fails
 * (the store's normal delivery rule then applies).
 */
export async function deliveryExtraPaise(items: Item[], pin: string, cod: boolean, orderTotalPaise: number): Promise<number> {
  if (!/^\d{6}$/.test(pin) || !items.length || delhiveryMissing()) return 0;
  try {
    const { data } = await createAdminClient()
      .from("product_variants")
      .select("id, products(name, pkg_length_cm, pkg_width_cm, pkg_height_cm, pkg_weight_kg)")
      .in("id", items.map((i) => i.variantId));
    type P = { name: string; pkg_length_cm: number | null; pkg_width_cm: number | null; pkg_height_cm: number | null; pkg_weight_kg: number | null };
    const rows = (data as { id: string; products: P | P[] | null }[] | null) ?? [];
    const lines: DelhiveryLine[] = items.map((i) => {
      const r = rows.find((x) => x.id === i.variantId);
      const p = (Array.isArray(r?.products) ? r?.products[0] : r?.products) ?? null;
      const n = (v: number | null | undefined) => (v === null || v === undefined ? null : Number(v));
      return { name: p?.name ?? "", quantity: i.quantity, hsn: "", pkg: { lengthCm: n(p?.pkg_length_cm), widthCm: n(p?.pkg_width_cm), heightCm: n(p?.pkg_height_cm), weightKg: n(p?.pkg_weight_kg), type: null } };
    });
    const box = combineBox(lines);
    if (box.missing.length || !box.weightKg || !box.lengthCm || !box.widthCm || !box.heightCm) return 0;
    const origin = (await listPickups())[0]?.pin ?? "";
    if (!/^\d{6}$/.test(origin)) return 0;
    const grams = chargeableGrams({ lengthCm: box.lengthCm, widthCm: box.widthCm, heightCm: box.heightCm, weightKg: box.weightKg });
    // COD charge depends on the amount: round to ₹500 so the cache is shared.
    const codRupees = cod ? Math.ceil(orderTotalPaise / 100 / 500) * 500 : 0;
    const paise = await rate(grams, origin, pin, cod, codRupees);
    return paise === null ? 0 : extraAbove(paise, STORE_PAID_DELIVERY);
  } catch {
    return 0;
  }
}
