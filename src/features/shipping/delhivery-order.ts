import "server-only";
import { getCompany } from "@/features/company";
import { getOrderDetail } from "@/features/orders/queries";
import { createClient } from "@/lib/supabase/server";
import { combineBox, type DelhiveryLine, type DelhiveryOrderInput, type PackageSize } from "./delhivery-payload";
import { delhiveryConfig, delhiveryMissing, pickupPin, shippingCharge } from "./delhivery";
import { chargeableGrams, chargeText } from "./delhivery-payload";
import { findPickup } from "./delhivery-pickups";
import { toEnglish } from "./to-english";

type Order = NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>;

const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v) || null);

/** Each order line with its product's saved box size (0075). Tolerant before that update. */
export async function orderLinesWithPackages(o: Order): Promise<DelhiveryLine[]> {
  const ids = [...new Set(o.order_items.map((i) => i.variant_id).filter((v): v is string => Boolean(v)))];
  const sizes = new Map<string, PackageSize>();
  if (ids.length) {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("product_variants")
      .select("id, product:products(pkg_length_cm, pkg_width_cm, pkg_height_cm, pkg_weight_kg, pkg_type)")
      .in("id", ids);
    if (!error) {
      type Row = { id: string; product: Record<string, unknown> | Record<string, unknown>[] | null };
      for (const r of (data ?? []) as unknown as Row[]) {
        const p = (Array.isArray(r.product) ? r.product[0] : r.product) ?? {};
        sizes.set(r.id, { lengthCm: n(p.pkg_length_cm), widthCm: n(p.pkg_width_cm), heightCm: n(p.pkg_height_cm), weightKg: n(p.pkg_weight_kg), type: (p.pkg_type as string | null) ?? null });
      }
    }
  }
  const none: PackageSize = { lengthCm: null, widthCm: null, heightCm: null, weightKg: null, type: null };
  return o.order_items.map((i) => ({
    name: `${i.product_name}${i.variant_name && i.variant_name !== "Default" ? ` (${i.variant_name})` : ""}`,
    quantity: i.quantity,
    hsn: i.hsn_code,
    gst: Number(i.gst_rate) > 0,
    pkg: (i.variant_id && sizes.get(i.variant_id)) || none,
  }));
}

/** Everything the "Send to Delhivery" card shows before sending. */
export async function delhiveryDraft(o: Order) {
  const lines = await orderLinesWithPackages(o);
  const box = combineBox(lines);
  const types = [...new Set(lines.map((l) => l.pkg.type).filter(Boolean))].join(", ");
  return { box, packageType: types };
}

/** Amount the courier collects for a COD order (paise): total less any advance already paid online. */
export function codCollectPaise(o: Order): number {
  // The advance counts only once paid (a pending / cancelled order never paid it).
  const advancePaid = (o.cod_advance ?? 0) > 0 && !["pending", "cancelled"].includes(o.status);
  return Math.max(0, o.grand_total - (advancePaid ? (o.cod_advance ?? 0) : 0));
}

export async function buildOrderInput(o: Order, box: DelhiveryOrderInput["box"]): Promise<DelhiveryOrderInput> {
  const company = await getCompany();
  const cfg = delhiveryConfig();
  const a = (o.shipping_address ?? {}) as Record<string, string | null | undefined>;
  const s = (v: string | null | undefined) => (v ?? "").toString().trim();
  const lines = await orderLinesWithPackages(o);
  const addr = s(company.address);
  const returnPin = (process.env.DELHIVERY_RETURN_PIN ?? "").trim();
  const returnCity = (process.env.DELHIVERY_RETURN_CITY ?? "").trim() || (/kozhikode|calicut/i.test(addr) ? "Kozhikode" : "");
  // Couriers need English: Malayalam (or other script) address parts are converted.
  const en = await toEnglish({
    name: s(a.full_name) || o.customer_name,
    line1: s(a.line1),
    line2: s(a.line2),
    landmark: s(a.landmark),
    city: s(a.city),
    state: s(a.state),
  });
  return {
    orderNumber: o.order_number,
    placedAt: o.placed_at,
    customer: { ...en, phone: s(a.phone) || o.customer_phone, pin: s(a.postal_code) } as DelhiveryOrderInput["customer"],
    cod: o.payment_method === "cod" && o.payment_status !== "paid",
    grandTotal: o.grand_total,
    codCollect: codCollectPaise(o),
    lines,
    box,
    seller: { name: "KING DAY", address: addr, gstin: company.gstin, phone: company.phone || company.whatsapp },
    pickupLocation: cfg.pickupLocation,
    // Return address: the one saved on the Delhivery warehouse, unless DELHIVERY_RETURN_PIN is set here.
    returnAddress: returnPin
      ? { name: "KING DAY", address: addr, city: returnCity, state: (process.env.DELHIVERY_RETURN_STATE ?? "").trim() || "Kerala", pin: returnPin, phone: company.phone || company.whatsapp }
      : null,
    shippingMode: cfg.shippingMode,
  };
}

/** Charge line for the order page: estimate before sending, or the charge saved with the AWB. */
export async function delhiveryChargeLine(o: Order, input: DelhiveryOrderInput | null, bookedShipmentId: string | null): Promise<string | null> {
  if (bookedShipmentId) {
    const supabase = await createClient();
    const { data, error } = await supabase.from("shipments").select("courier_charge").eq("id", bookedShipmentId).maybeSingle();
    const paise = error ? null : ((data as { courier_charge?: number | null } | null)?.courier_charge ?? null);
    if (paise) return `≈ ₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })} incl. GST`;
    // Sent before charges were saved: show the estimate for the order's box and PIN.
  }
  if (!input || delhiveryMissing() || !input.box.weightKg) return null;
  // (booked orders: the order's own COD/prepaid, box and PIN)
  const r = await shippingCharge({ mode: input.shippingMode, grams: chargeableGrams(input.box), originPin: (await findPickup(input.pickupLocation))?.pin || pickupPin(input.seller.address), destPin: input.customer.pin, cod: input.cod, codAmount: input.codCollect / 100 });
  return "error" in r ? r.error : `${chargeText(r)}${bookedShipmentId ? " (estimate)" : ""}`;
}

/**
 * Called when the order page loads: if the courier shows the booked shipment as cancelled
 * (e.g. cancelled on the Delhivery / Shiprocket panel), clear the AWB here so it can be sent again.
 */
export async function syncCancelledShipment(shipmentId: string, carrier: string, awb: string, status: string): Promise<boolean> {
  if (!/^cancel/i.test(status.trim())) return false;
  const supabase = await createClient();
  const { error } = await supabase
    .from("shipments")
    .update({ carrier: null, tracking_number: null, tracking_url: null, status: "pending", courier_meta: { cancelled: `${carrier} AWB ${awb}` } })
    .eq("id", shipmentId)
    .eq("tracking_number", awb);
  return !error;
}
