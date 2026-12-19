"use server";

import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { trackWaybill } from "./delhivery";
import { srTrack } from "./shiprocket";
import { trackingUrl, type TrackScan } from "./delhivery-payload";

export type TrackState = {
  error?: string;
  result?: { orderNumber: string; carrier: string; awb: string; status: string; location: string; at: string; scans: TrackScan[]; live: boolean; link?: string };
};

/** Public order tracking: order number + the phone number used on the order. */
export async function trackOrderAction(_: TrackState, fd: FormData): Promise<TrackState> {
  if (!isSupabaseConfigured) return { error: "Tracking is not available right now." };
  const orderNumber = String(fd.get("order") ?? "").trim().toUpperCase().slice(0, 40);
  const phone = String(fd.get("phone") ?? "").replace(/\D/g, "").slice(-10);
  if (!orderNumber || phone.length !== 10) return { error: "Enter your order number and 10-digit phone number." };
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("orders")
    .select("order_number, customer_phone, shipping_address, status, shipments(carrier, tracking_number, tracking_url, status, created_at)")
    .ilike("order_number", orderNumber)
    .maybeSingle();
  type Row = { order_number: string; customer_phone: string; shipping_address: { phone?: string } | null; status: string; shipments: { carrier: string | null; tracking_number: string | null; tracking_url: string | null; status: string; created_at: string }[] };
  const o = data as Row | null;
  const phones = [o?.customer_phone, o?.shipping_address?.phone].map((p) => (p ?? "").replace(/\D/g, "").slice(-10));
  if (!o || !phones.includes(phone)) return { error: "No order found with that order number and phone number." };
  const s = [...(o.shipments ?? [])].sort((x, y) => y.created_at.localeCompare(x.created_at)).find((x) => x.tracking_number);
  if (!s?.tracking_number) {
    return { result: { orderNumber: o.order_number, carrier: "", awb: "", status: `Order ${o.status.replace(/_/g, " ")} · not shipped yet`, location: "", at: "", scans: [], live: false } };
  }
  const live = /shiprocket/i.test(s.carrier ?? "") ? await srTrack(s.tracking_number) : /delhivery/i.test(s.carrier ?? "") ? await trackWaybill(s.tracking_number) : null;
  return {
    result: {
      orderNumber: o.order_number,
      carrier: s.carrier ?? "Courier",
      awb: s.tracking_number,
      status: live?.status || s.status.replace(/_/g, " "),
      location: live?.location ?? "",
      at: live?.at ?? "",
      scans: live?.scans.slice(0, 30) ?? [],
      live: Boolean(live),
      link: /delhivery/i.test(s.carrier ?? "") && !/shiprocket/i.test(s.carrier ?? "") ? trackingUrl(s.tracking_number) : (s.tracking_url ?? undefined),
    },
  };
}
