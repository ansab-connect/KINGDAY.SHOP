import "server-only";
import { parseBestFit, parseEstimate, parseGstSeller, type BillingSettings } from "@/features/billing/settings-shared";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Billing settings, read with the service key on the server (they are printed on documents
 * that customers may open, e.g. the estimate header), but only edited by staff with the
 * Settings permission. Numbering is read through RLS (null when the user may not see it).
 */
export async function getBillingSettings(withNumbering = false): Promise<BillingSettings> {
  if (!isSupabaseConfigured) return { estimate: parseEstimate(null), gstSeller: parseGstSeller(null), bestFit: parseBestFit(null), numbering: null };
  const { data } = await createAdminClient().from("store_settings").select("key, value").in("key", ["billing.estimate", "billing.gst_seller", "billing.best_fit"]);
  const byKey = new Map(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, r.value]));
  let numbering: BillingSettings["numbering"] = null;
  if (withNumbering) {
    const { data: n } = await (await createClient()).rpc("gst_invoice_numbering");
    const row = (n as { prefix: string; pad: number; next_value: number }[] | null)?.[0];
    numbering = row ? { prefix: row.prefix, pad: row.pad, next_value: Number(row.next_value) } : null;
  }
  return { estimate: parseEstimate(byKey.get("billing.estimate")), gstSeller: parseGstSeller(byKey.get("billing.gst_seller")), bestFit: parseBestFit(byKey.get("billing.best_fit")), numbering };
}
