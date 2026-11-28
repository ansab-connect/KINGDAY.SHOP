"use server";

import { refresh } from "next/cache";
import { assertCan } from "@/features/auth/session";
import { GST_RATES, type GstDetails } from "@/features/orders/gst";
import { createAdminClient } from "@/lib/supabase/admin";

export async function saveGstDetailsAction(orderId: string, d: GstDetails): Promise<{ ok: boolean; message: string }> {
  try {
    await assertCan("orders", "edit");
  } catch {
    return { ok: false, message: "You don't have permission to edit orders." };
  }
  const gstin = (d.buyer_gstin ?? "").trim().toUpperCase();
  if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)) return { ok: false, message: "Buyer GSTIN should be 15 letters/numbers." };
  const items: GstDetails["items"] = {};
  for (const [id, v] of Object.entries(d.items ?? {})) {
    const rate = Number(v.rate);
    if (!GST_RATES.includes(rate)) return { ok: false, message: "Choose a GST rate." };
    items[id] = { hsn: String(v.hsn ?? "").replace(/[^0-9]/g, "").slice(0, 8), rate };
  }
  const clean: GstDetails = {
    invoice_no: String(d.invoice_no ?? "").trim().slice(0, 30) || undefined,
    invoice_date: /^\d{4}-\d{2}-\d{2}$/.test(d.invoice_date ?? "") ? d.invoice_date : undefined,
    buyer_gstin: gstin || undefined,
    ship_hsn: String(d.ship_hsn ?? "").replace(/[^0-9]/g, "").slice(0, 8) || undefined,
    items,
  };
  const { error } = await createAdminClient().from("orders").update({ gst_details: clean }).eq("id", orderId);
  if (error) return { ok: false, message: "Could not save." };
  refresh();
  return { ok: true, message: "GST details saved." };
}
