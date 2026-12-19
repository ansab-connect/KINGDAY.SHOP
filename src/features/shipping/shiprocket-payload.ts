/** Shiprocket (apiv2.shiprocket.in) payload builders and response readers. Pure, so they can be tested. */
import type { DelhiveryOrderInput, TrackInfo, TrackScan } from "./delhivery-payload";

export type SrRate = { courierId: number; name: string; total: number; cod: number; etd: string; days: string; rating: number };
export type SrPickup = { name: string; pin: string; city: string; address: string };

const clean = (v: unknown, max = 200) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const num = (v: unknown) => (typeof v === "number" ? v : Number(v)) || 0;

/** "2026-12-19 10:30" in India time. */
export function srDate(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 330 * 60000);
  return d.toISOString().slice(0, 16).replace("T", " ");
}

/** POST /orders/create/adhoc body. Amounts in rupees, weight in kg, sizes in cm. */
export function buildAdhocOrder(o: DelhiveryOrderInput, pickupLocation: string, email: string) {
  const c = o.customer;
  const [first, ...rest] = clean(c.name, 100).split(" ");
  const lines: { name: string; quantity: number; hsn: string | null; gst?: boolean }[] = o.lines.length ? o.lines : [{ name: o.productsDesc ?? "Products", quantity: 1, hsn: null }];
  const total = o.grandTotal / 100;
  // Spread the order total over the units so the items add up to it (Shiprocket checks sub_total).
  const units = lines.reduce((s, l) => s + l.quantity, 0) || 1;
  const each = Math.round((total / units) * 100) / 100;
  return {
    order_id: o.orderNumber,
    order_date: srDate(o.placedAt),
    pickup_location: pickupLocation,
    billing_customer_name: first || "Customer",
    billing_last_name: rest.join(" "),
    billing_address: clean([c.line1, c.line2].filter(Boolean).join(", "), 190),
    billing_address_2: clean(c.landmark, 100),
    billing_city: clean(c.city, 60),
    billing_pincode: c.pin,
    billing_state: clean(c.state, 60),
    billing_country: "India",
    billing_email: email,
    billing_phone: c.phone,
    shipping_is_billing: true,
    order_items: lines.map((l, i) => ({ name: clean(l.name || o.productsDesc, 150) || "Product", sku: `${o.orderNumber}-${i + 1}`, units: l.quantity, selling_price: each, ...(l.gst && l.hsn ? { hsn: l.hsn } : {}) })),
    payment_method: o.cod ? "COD" : "Prepaid",
    sub_total: Math.round(each * units * 100) / 100,
    length: o.box.lengthCm,
    breadth: o.box.widthCm,
    height: o.box.heightCm,
    weight: o.box.weightKg,
  };
}

/** GET /courier/serviceability → couriers, cheapest first; recommended id. */
export function readRates(body: unknown): { rates: SrRate[]; recommended: number | null } {
  const d = (body as { data?: Record<string, unknown> } | null)?.data ?? {};
  const list = Array.isArray(d.available_courier_companies) ? (d.available_courier_companies as Record<string, unknown>[]) : [];
  const rates = list
    .map((c) => ({ courierId: num(c.courier_company_id), name: clean(c.courier_name, 80), total: num(c.rate), cod: num(c.cod_charges), etd: clean(c.etd, 40), days: clean(c.estimated_delivery_days, 10), rating: num(c.rating) }))
    .filter((r) => r.courierId && r.total > 0)
    .sort((a, b) => a.total - b.total);
  const rec = num(d.recommended_courier_company_id ?? d.shiprocket_recommended_courier_id);
  return { rates, recommended: rec || null };
}

/** GET /settings/company/pickup → pickup locations. */
export function readPickups(body: unknown): SrPickup[] {
  const d = (body as { data?: { shipping_address?: Record<string, unknown>[] } } | null)?.data;
  return (d?.shipping_address ?? []).map((a) => ({ name: clean(a.pickup_location, 80), pin: clean(a.pin_code, 6), city: clean(a.city, 60), address: clean([a.address, a.address_2].filter(Boolean).join(", "), 200) })).filter((p) => p.name);
}

/** GET /courier/track/awb/{awb} → status and scans. */
export function readSrTrack(body: unknown): TrackInfo | null {
  const t = (body as { tracking_data?: Record<string, unknown> } | null)?.tracking_data;
  if (!t) return null;
  const acts = Array.isArray(t.shipment_track_activities) ? (t.shipment_track_activities as Record<string, unknown>[]) : [];
  const scans: TrackScan[] = acts.map((a) => ({ status: clean(a.activity ?? a["sr-status-label"], 120), location: clean(a.location, 80), at: clean(a.date, 40), note: "" }));
  const first = Array.isArray(t.shipment_track) ? (t.shipment_track as Record<string, unknown>[])[0] : null;
  return { status: clean(first?.current_status, 60) || scans[0]?.status || "", statusType: "", location: scans[0]?.location ?? "", at: scans[0]?.at ?? "", scans };
}

export function srTrackingUrl(awb: string): string {
  return `https://shiprocket.co/tracking/${encodeURIComponent(awb)}`;
}
