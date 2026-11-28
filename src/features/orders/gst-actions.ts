"use server";

import { refresh } from "next/cache";
import { assertCan } from "@/features/auth/session";
import { GST_RATES, estimateLines, type GstDetails } from "@/features/orders/gst";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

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
  const admin = createAdminClient();
  const { data: o } = await admin.from("orders").select("subtotal, discount_total, shipping_total, grand_total, order_items(id, product_name, variant_name, sku, quantity, line_total)").eq("id", orderId).single();
  if (!o) return { ok: false, message: "Order not found." };
  const est = new Map(estimateLines(o as never, null, true).map((l) => [l.key, l.total]));
  const prices: Record<string, number> = {};
  for (const [id, v] of Object.entries(d.prices ?? {})) {
    const p = Math.round(Number(v));
    const e = est.get(id);
    if (e == null || !Number.isFinite(p)) continue;
    if (p < 0 || p > e) return { ok: false, message: "A GST bill price can't be more than the order price." };
    if (e - p >= 100) prices[id] = p;
  }
  const reason = String(d.discount_reason ?? "").trim().slice(0, 200);
  if (Object.keys(prices).length && reason.length < 3) return { ok: false, message: "Write why the GST bill has a discount." };
  const clean: GstDetails = {
    invoice_no: String(d.invoice_no ?? "").trim().slice(0, 30) || undefined,
    invoice_date: /^\d{4}-\d{2}-\d{2}$/.test(d.invoice_date ?? "") ? d.invoice_date : undefined,
    buyer_gstin: gstin || undefined,
    ship_hsn: String(d.ship_hsn ?? "").replace(/[^0-9]/g, "").slice(0, 8) || undefined,
    tax_type: d.tax_type === "intra" || d.tax_type === "inter" ? d.tax_type : "auto",
    items,
    ...(Object.keys(prices).length ? { prices, discount_reason: reason } : {}),
  };
  const { error } = await admin.from("orders").update({ gst_details: clean }).eq("id", orderId);
  if (error) return { ok: false, message: "Could not save." };
  refresh();
  return { ok: true, message: "GST details saved." };
}

/** After-sale price change (extra discount or damage). Changes the real order total, so every bill and report follows. */
export async function adjustOrderPriceAction(orderId: string, rupees: number, kind: string, reason: string): Promise<{ ok: boolean; message: string }> {
  const paise = Math.round(Number(rupees) * 100);
  if (!Number.isFinite(paise) || paise === 0) return { ok: false, message: "Enter the amount in rupees." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("adjust_order_price", { p_order: orderId, p_amount: paise, p_kind: kind, p_reason: reason });
  if (error) return { ok: false, message: error.message.replace(/^.*?: /, "") || "Could not change the price." };
  refresh();
  return { ok: true, message: `Saved. New order total ₹${(Number(data) / 100).toLocaleString("en-IN")}.` };
}

/** Take an order off the GST bills (made by mistake). Its customer bill and accounts don't change. */
export async function removeGstDetailsAction(orderId: string): Promise<{ ok: boolean; message: string }> {
  try {
    await assertCan("orders", "edit");
  } catch {
    return { ok: false, message: "You don't have permission to edit orders." };
  }
  const { error } = await createAdminClient().from("orders").update({ gst_details: null }).eq("id", orderId);
  if (error) return { ok: false, message: "Could not remove." };
  refresh();
  return { ok: true, message: "GST bill removed. It no longer counts in GST Returns." };
}
