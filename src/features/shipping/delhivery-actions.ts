"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { assertCan } from "@/features/auth/session";
import { CATALOG_TAG } from "@/features/catalog/cache-tags";
import { fail, ok, type FormState } from "@/features/forms";
import { getOrderDetail } from "@/features/orders/queries";
import { queuePushDispatch } from "@/features/push/send";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { checkPincode, createShipment, createWarehouse, editWarehouse, delhiveryConfig, delhiveryMissing, pickupPin, shippingCharge } from "./delhivery";
import { findPickup } from "./delhivery-pickups";
import { cancelWaybill } from "./delhivery";
import { shiprocketMissing, srBook, srCancel, srPickups, srRates } from "./shiprocket";
import { buildAdhocOrder, srTrackingUrl, type SrRate } from "./shiprocket-payload";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCompany } from "@/features/company";
import { buildOrderInput } from "./delhivery-order";
import { buildCreatePayload, chargeableGrams, chargeText, trackingUrl } from "./delhivery-payload";

async function canEditOrders(): Promise<string | null> {
  if (!isSupabaseConfigured) return "Saving is disabled until Supabase is connected.";
  try {
    await assertCan("orders", "edit");
    return null;
  } catch {
    return "You don't have permission to do that.";
  }
}

/** Check the order's delivery PIN with Delhivery (prepaid / COD / remote area). */
export async function checkDelhiveryPincodeAction(_: FormState, fd: FormData): Promise<FormState> {
  const denied = await canEditOrders();
  if (denied) return fail(denied);
  const missing = delhiveryMissing();
  if (missing) return fail(missing);
  const pin = String(fd.get("pin") ?? "").trim();
  const r = await checkPincode(pin);
  if ("error" in r) return fail(r.error);
  if (!r.serviceable) return fail(`Delhivery does not deliver to ${pin}. Use another courier for this order.`);
  const cod = String(fd.get("cod") ?? "") === "1";
  if (cod && !r.cod) return fail(`Delhivery delivers to ${pin} (${r.district}) but NOT cash on delivery. Ask the customer to pay online, or use another courier.`);
  return ok(`Delhivery delivers to ${pin}${r.district ? ` (${r.district})` : ""}: prepaid ${r.prepaid ? "yes" : "no"}, COD ${r.cod ? "yes" : "no"}${r.oda ? " · remote area (ODA), may take longer" : ""}.`);
}

/** Approximate Delhivery charge for the values now in the send form (PIN, COD/prepaid, box). */
export async function estimateDelhiveryChargeAction(fd: FormData): Promise<{ ok: boolean; text: string; rates?: SrRate[]; recommended?: number | null }> {
  const denied = await canEditOrders();
  if (denied) return { ok: false, text: denied };
  if (String(fd.get("courier") ?? "") === "Shiprocket") return shiprocketEstimate(fd);
  const missing = delhiveryMissing();
  if (missing) return { ok: false, text: missing };
  const f = (k: string) => Number(String(fd.get(k) ?? "").replace(/[^\d.]/g, "")) || 0;
  const box = { lengthCm: f("length"), widthCm: f("width"), heightCm: f("height"), weightKg: f("weight") };
  if (!box.weightKg) return { ok: false, text: "Enter the box weight first." };
  const cod = String(fd.get("payment_mode") ?? "") === "COD";
  const pickName = String(fd.get("pickup") ?? "");
  if (!pickName) return { ok: false, text: "Choose the pickup location first." };
  const r = await shippingCharge({ mode: delhiveryConfig().shippingMode, grams: chargeableGrams(box), originPin: (await findPickup(String(fd.get("pickup") ?? "")))?.pin || pickupPin((await getCompany()).address), destPin: String(fd.get("pin") ?? "").trim(), cod, codAmount: f("cod_amount") });
  if ("error" in r) return { ok: false, text: r.error };
  return { ok: true, text: chargeText(r) };
}


/** Shiprocket couriers and rates for the form's pickup, PIN, box and payment. */
async function shiprocketEstimate(fd: FormData): Promise<{ ok: boolean; text: string; rates?: SrRate[]; recommended?: number | null }> {
  const missing = shiprocketMissing();
  if (missing) return { ok: false, text: missing };
  const f = (k: string) => Number(String(fd.get(k) ?? "").replace(/[^\d.]/g, "")) || 0;
  const pickName = String(fd.get("pickup") ?? "");
  if (!pickName) return { ok: false, text: "Choose the pickup location first." };
  const list = await srPickups();
  if ("error" in list) return { ok: false, text: `Shiprocket: ${list.error}` };
  const pick = list.find((x) => x.name === pickName);
  if (!pick) return { ok: false, text: "That pickup isn't in Shiprocket." };
  if (!f("weight")) return { ok: false, text: "Enter the box weight first." };
  const cod = String(fd.get("payment_mode") ?? "") === "COD";
  const r = await srRates({ pickupPin: pick.pin, deliveryPin: String(fd.get("pin") ?? "").trim(), weightKg: f("weight"), cod, codAmount: f(cod ? "cod_amount" : "total_amount"), lengthCm: f("length"), widthCm: f("width"), heightCm: f("height") });
  if ("error" in r) return { ok: false, text: `Shiprocket: ${r.error}` };
  const best = r.rates[0];
  return { ok: true, text: `From ₹${best.total} (${best.name})${best.cod ? ` incl. COD ₹${best.cod}` : ""} · choose the courier below`, rates: r.rates.slice(0, 12), recommended: r.recommended };
}

const num = (max: number) => z.coerce.number({ error: "Enter a number." }).positive("Must be more than 0.").max(max, `Up to ${max}.`);
const text = (max: number, msg: string) => z.string().trim().min(1, msg).max(max, `Up to ${max} characters.`);
const rupee = z.coerce.number({ error: "Enter an amount." }).min(0, "Can't be negative.").max(49999, "₹50,000+ needs an e-way bill; book on the Delhivery panel.");
const sendSchema = z.object({
  orderId: z.uuid(),
  name: text(100, "Enter the customer name."),
  phone: z.string().transform((v) => v.replace(/\D/g, "").slice(-10)).refine((v) => v.length === 10, "Enter a 10-digit phone."),
  add: text(400, "Enter the address."),
  city: text(60, "Enter the city."),
  state: text(60, "Enter the state."),
  pin: z.string().trim().regex(/^\d{6}$/, "PIN is 6 digits."),
  payment_mode: z.enum(["COD", "Prepaid"]),
  cod_amount: rupee.default(0),
  total_amount: rupee.refine((v) => v > 0, "Enter the invoice value."),
  products_desc: text(300, "Describe the products."),
  seller_name: text(100, "Enter the seller name."),
  pickup: z.string().trim().min(1, "Choose the pickup location.").max(80),
  courier: z.enum(["Delhivery", "Shiprocket"]).default("Delhivery"),
  sr_courier: z.coerce.number().int().min(0).default(0),
  sr_rate: z.coerce.number().min(0).default(0),
  length: num(500),
  width: num(500),
  height: num(500),
  weight: num(500),
});

/** Manual only: book this order with Delhivery and save the AWB on the order's shipment. */
export async function sendToDelhiveryAction(_: FormState, fd: FormData): Promise<FormState> {
  const denied = await canEditOrders();
  if (denied) return fail(denied);
  const missing = delhiveryMissing();
  if (missing) return fail(missing);
  const g = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  const parsed = sendSchema.safeParse({
    orderId: g("orderId"),
    name: g("name"),
    phone: g("phone"),
    add: g("add"),
    city: g("city"),
    state: g("state"),
    pin: g("pin"),
    payment_mode: g("payment_mode"),
    cod_amount: g("cod_amount") || 0,
    total_amount: g("total_amount"),
    products_desc: g("products_desc"),
    seller_name: g("seller_name"),
    pickup: g("pickup"),
    courier: g("courier") || "Delhivery",
    sr_courier: g("sr_courier") || 0,
    sr_rate: g("sr_rate") || 0,
    length: fd.get("length"),
    width: fd.get("width"),
    height: fd.get("height"),
    weight: fd.get("weight"),
  });
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return fail("Please fix the highlighted fields.", fe);
  }
  const p = parsed.data;
  const o = await getOrderDetail(p.orderId, { staff: true });
  if (!o) return fail("Order not found.");
  const booked = o.shipments.find((s) => /delhivery|shiprocket/i.test(s.carrier ?? "") && s.tracking_number);
  if (booked) return fail(`Already sent with ${booked.carrier} (AWB ${booked.tracking_number}). Cancel it first.`);

  const base = await buildOrderInput(o, { lengthCm: p.length, widthCm: p.width, heightCm: p.height, weightKg: p.weight });
  // What was typed on the order page wins (sent to Delhivery only; the order is not changed).
  const cod = p.payment_mode === "COD";
  if (cod && p.cod_amount <= 0) return fail("Enter the COD amount to collect, or choose Prepaid.", { cod_amount: "Enter the amount." });
  const input = {
    ...base,
    customer: { name: p.name, phone: p.phone, line1: p.add, line2: "", landmark: "", city: p.city, state: p.state, pin: p.pin },
    cod,
    codCollect: Math.round(p.cod_amount * 100),
    grandTotal: Math.round(p.total_amount * 100),
    productsDesc: p.products_desc,
    seller: { ...base.seller, name: p.seller_name },
  };
  const c = input.customer;
  if (p.courier === "Shiprocket") return sendWithShiprocket(o, input, p.pickup, p.sr_courier || null, p.sr_rate);
  // Pickup location chosen on the form (must be one registered here); default = DELHIVERY_PICKUP_LOCATION.
  const pick = await findPickup(p.pickup);
  if (!pick) return fail("Choose a pickup location from the list.", { pickup: "Not in the list." });
  if (pick) input.pickupLocation = pick.name;

  // Serviceability first, so a COD order is never booked where COD isn't allowed.
  const svc = await checkPincode(c.pin);
  if ("error" in svc) return fail(svc.error);
  if (!svc.serviceable) return fail(`Delhivery does not deliver to ${c.pin}.`);
  if (input.cod && !svc.cod) return fail(`Delhivery has no cash on delivery at ${c.pin}.`);

  const result = await createShipment(buildCreatePayload(input));
  if (!result.ok) return fail(`Delhivery: ${result.error}`);

  // Customers get Delhivery's own tracking link with the AWB (WhatsApp, My Orders, /track).
  const row = { carrier: "Delhivery", tracking_number: result.waybill, tracking_url: trackingUrl(result.waybill), status: "packed" as const };
  const supabase = await createClient();
  const open = [...o.shipments].sort((x, y) => y.created_at.localeCompare(x.created_at)).find((s) => !s.tracking_number);
  const { error } = open
    ? await supabase.from("shipments").update(row).eq("id", open.id).eq("order_id", o.id)
    : await supabase.from("shipments").insert({ ...row, order_id: o.id });
  refresh();
  queuePushDispatch();
  if (error) return fail(`Booked with Delhivery (AWB ${result.waybill}) but couldn't save it here. Write it in Shipment & tracking.`);
  // Keep the approximate charge with the AWB (0076; skipped quietly before that update).
  const est = await shippingCharge({ mode: input.shippingMode, grams: chargeableGrams(input.box), originPin: pick?.pin || pickupPin(input.seller.address), destPin: c.pin, cod: input.cod, codAmount: input.codCollect / 100 });
  if (!("error" in est)) await supabase.from("shipments").update({ courier_charge: Math.round(est.total * 100) }).eq("order_id", o.id).eq("tracking_number", result.waybill);
  return ok(`Sent to Delhivery. AWB ${result.waybill}.`);
}

// ---------------------------------------------------------------- Box sizes from a purchase entry
const sizeRow = z.object({
  variant_id: z.uuid(),
  length: z.coerce.number().positive().max(500).nullable(),
  width: z.coerce.number().positive().max(500).nullable(),
  height: z.coerce.number().positive().max(500).nullable(),
  weight: z.coerce.number().positive().max(500).nullable(),
  type: z.string().trim().max(40).nullable(),
});
export type PackageSizeRow = z.input<typeof sizeRow>;

/** Save box size / weight on the products of a purchase's lines (only the values given). */
export async function savePackageSizesAction(rows: PackageSizeRow[]): Promise<{ ok: boolean; message: string }> {
  try {
    await assertCan("products", "edit");
  } catch {
    return { ok: false, message: "No permission to change product box sizes." };
  }
  const parsed = z.array(sizeRow).max(200).safeParse(rows);
  if (!parsed.success) return { ok: false, message: "Box sizes: use numbers more than 0." };
  if (!parsed.data.length) return { ok: true, message: "" };
  const supabase = await createClient();
  const { data: vs } = await supabase.from("product_variants").select("id, product_id").in("id", parsed.data.map((r) => r.variant_id));
  const productOf = new Map(((vs ?? []) as { id: string; product_id: string }[]).map((v) => [v.id, v.product_id]));
  let saved = 0;
  for (const r of parsed.data) {
    const pid = productOf.get(r.variant_id);
    if (!pid) continue;
    const patch: Record<string, number | string> = {};
    if (r.length) patch.pkg_length_cm = r.length;
    if (r.width) patch.pkg_width_cm = r.width;
    if (r.height) patch.pkg_height_cm = r.height;
    if (r.weight) patch.pkg_weight_kg = r.weight;
    if (r.type) patch.pkg_type = r.type;
    if (!Object.keys(patch).length) continue;
    const { error } = await supabase.from("products").update(patch).eq("id", pid);
    if (error) return { ok: false, message: "Box sizes need database update 0075." };
    saved++;
  }
  if (saved) updateTag(CATALOG_TAG);
  return { ok: true, message: saved ? `Box size saved on ${saved} product${saved === 1 ? "" : "s"}.` : "" };
}

const pickupSchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(60).regex(/^[A-Za-z0-9 .-]+$/, "Letters, numbers, spaces only."),
  address: z.string().trim().min(10, "Enter the full address.").max(300).refine((v) => !/[&#%;\\]/.test(v), "Don't use & # % ; \\"),
  city: text(60, "Enter the city."),
  state: text(60, "Enter the state."),
  pin: z.string().trim().regex(/^\d{6}$/, "PIN is 6 digits."),
  phone: z.string().transform((v) => v.replace(/\D/g, "").slice(-10)).refine((v) => v.length === 10, "Enter a 10-digit phone."),
  email: z.email("Enter an email."),
});

/** Register a new pickup location with Delhivery and add it to the send form's list. */
export async function registerDelhiveryPickupAction(_: FormState, fd: FormData): Promise<FormState> {
  const denied = await canEditOrders();
  if (denied) return fail(denied);
  const missing = delhiveryMissing();
  if (missing) return fail(missing);
  const g = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  const parsed = pickupSchema.safeParse({ name: g("name"), address: g("address"), city: g("city"), state: g("state"), pin: g("pin"), phone: g("phone"), email: g("email") });
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return fail("Please fix the highlighted fields.", fe);
  }
  const w = { ...parsed.data, name: parsed.data.name.toUpperCase() };
  if (await findPickup(w.name)) return fail(`${w.name} is already in the list.`);
  const r = await createWarehouse(w);
  if (!r.ok && !r.exists) return fail(`Delhivery: ${r.error}`);
  const { error } = await createAdminClient().from("delhivery_pickups").insert({ name: w.name, address: w.address, city: w.city, pin: w.pin });
  if (error) return fail(`Registered with Delhivery, but couldn't save it here: ${error.message}`);
  refresh();
  return ok(r.ok ? `Pickup location ${w.name} added with Delhivery.` : `${w.name} was already with Delhivery; added to the list.`);
}

/** Change a pickup location's address / PIN / phone in Delhivery and in our list. */
export async function editDelhiveryPickupAction(_: FormState, fd: FormData): Promise<FormState> {
  const denied = await canEditOrders();
  if (denied) return fail(denied);
  const missing = delhiveryMissing();
  if (missing) return fail(missing);
  const g = (k: string) => (typeof fd.get(k) === "string" ? (fd.get(k) as string) : "");
  const parsed = pickupSchema.omit({ state: true, email: true }).safeParse({ name: g("name"), address: g("address"), city: g("city"), pin: g("pin"), phone: g("phone") });
  if (!parsed.success) {
    const fe: Record<string, string> = {};
    for (const i of parsed.error.issues) fe[String(i.path[0])] ??= i.message;
    return fail("Please fix the highlighted fields.", fe);
  }
  const w = parsed.data;
  if (!(await findPickup(g("name")))) return fail("Pickup location not found.");
  const r = await editWarehouse({ name: g("name"), address: w.address, pin: w.pin, phone: w.phone });
  if (!r.ok) return fail(`Delhivery: ${r.error}`);
  await createAdminClient().from("delhivery_pickups").upsert({ name: g("name"), address: w.address, city: w.city, pin: w.pin });
  refresh();
  return ok(`${g("name")} updated in Delhivery.`);
}

type OrderRow = NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>;

/** Book with Shiprocket: order + AWB (chosen courier) + pickup request; saved like a Delhivery booking. */
async function sendWithShiprocket(o: OrderRow, input: Awaited<ReturnType<typeof buildOrderInput>>, pickupName: string, courierId: number | null, rate: number): Promise<FormState> {
  const missing = shiprocketMissing();
  if (missing) return fail(missing);
  const list = await srPickups();
  if ("error" in list) return fail(`Shiprocket: ${list.error}`);
  if (!list.some((x) => x.name === pickupName)) return fail("Choose a Shiprocket pickup location.", { pickup: "Not in Shiprocket." });
  const email = (o as { customer_email?: string | null }).customer_email || (await getCompany()).email || "orders@kingday.in";
  const r = await srBook(buildAdhocOrder(input, pickupName, email), courierId);
  if (!r.ok) return fail(`Shiprocket: ${r.error}`);
  const row = {
    carrier: `Shiprocket · ${r.courier}`,
    tracking_number: r.awb,
    tracking_url: srTrackingUrl(r.awb),
    status: "packed" as const,
  };
  const supabase = await createClient();
  const open = [...o.shipments].sort((x, y) => y.created_at.localeCompare(x.created_at)).find((s) => !s.tracking_number);
  const { data: saved, error } = open
    ? await supabase.from("shipments").update(row).eq("id", open.id).eq("order_id", o.id).select("id").single()
    : await supabase.from("shipments").insert({ ...row, order_id: o.id }).select("id").single();
  refresh();
  queuePushDispatch();
  if (error || !saved) return fail(`Booked with Shiprocket (AWB ${r.awb}) but couldn't save it here. Write it in Shipment & tracking.`);
  await supabase
    .from("shipments")
    .update({ courier_meta: { sr_order_id: r.orderId, sr_shipment_id: r.shipmentId, courier: r.courier, pickup: pickupName }, ...(rate > 0 ? { courier_charge: Math.round(rate * 100) } : {}) })
    .eq("id", (saved as { id: string }).id);
  return ok(`Sent with Shiprocket (${r.courier}). AWB ${r.awb}. ${r.pickupNote}`);
}

/** Cancel the order's booked courier shipment (before pickup) so it can be sent again. */
export async function cancelCourierShipmentAction(_: FormState, fd: FormData): Promise<FormState> {
  const denied = await canEditOrders();
  if (denied) return fail(denied);
  const orderId = String(fd.get("orderId") ?? "");
  if (!z.uuid().safeParse(orderId).success) return fail("Order not found.");
  const o = await getOrderDetail(orderId, { staff: true });
  if (!o) return fail("Order not found.");
  const s = o.shipments.find((x) => /delhivery|shiprocket/i.test(x.carrier ?? "") && x.tracking_number);
  if (!s?.tracking_number) return fail("Nothing to cancel.");
  const supabase = await createClient();
  if (/shiprocket/i.test(s.carrier ?? "")) {
    const { data } = await supabase.from("shipments").select("courier_meta").eq("id", s.id).maybeSingle();
    const meta = ((data as { courier_meta?: { sr_order_id?: number } } | null)?.courier_meta ?? {}) as { sr_order_id?: number };
    if (!meta.sr_order_id) return fail("Shiprocket order id not saved: cancel it on the Shiprocket panel.");
    const r = await srCancel(meta.sr_order_id);
    if (!r.ok) return fail(`Shiprocket: ${r.error}`);
  } else {
    const missing = delhiveryMissing();
    if (missing) return fail(missing);
    const r = await cancelWaybill(s.tracking_number);
    // Already cancelled on the Delhivery panel: just clear it here.
    if (!r.ok && !/already|cancel/i.test(r.error)) return fail(`Delhivery: ${r.error}`);
  }
  const { error } = await supabase
    .from("shipments")
    .update({ carrier: null, tracking_number: null, tracking_url: null, status: "pending", courier_meta: { cancelled: `${s.carrier} AWB ${s.tracking_number}` } })
    .eq("id", s.id);
  refresh();
  if (error) return fail(`Cancelled with the courier, but couldn't update it here: ${error.message}`);
  return ok(`Cancelled AWB ${s.tracking_number}. You can send it again now.`);
}


/** When a courier is chosen: does it deliver to this PIN (and COD if needed)? */
export async function courierAreaCheckAction(courier: string, pin: string, cod: boolean, pickupPin: string, weightKg: number): Promise<{ ok: boolean; text: string }> {
  const denied = await canEditOrders();
  if (denied) return { ok: false, text: denied };
  if (courier === "Shiprocket") {
    const missing = shiprocketMissing();
    if (missing) return { ok: false, text: missing };
    if (!/^\d{6}$/.test(pickupPin)) return { ok: false, text: "No Shiprocket pickup location to check from." };
    const r = await srRates({ pickupPin, deliveryPin: pin, weightKg: weightKg || 0.5, cod, codAmount: 0, lengthCm: 10, widthCm: 10, heightCm: 10 });
    if ("error" in r) return { ok: false, text: r.error };
    if (!r.rates.length) return { ok: false, text: `Shiprocket has no courier for ${pin}${cod ? " with cash on delivery" : ""}. Use another courier.` };
    return { ok: true, text: `Shiprocket delivers to ${pin}: ${r.rates.length} courier${r.rates.length > 1 ? "s" : ""} available${cod ? " (COD ok)" : ""}.` };
  }
  const missing = delhiveryMissing();
  if (missing) return { ok: false, text: missing };
  const r = await checkPincode(pin);
  if ("error" in r) return { ok: false, text: r.error };
  if (!r.serviceable) return { ok: false, text: `Delhivery does not deliver to ${pin}. Use another courier.` };
  if (cod && !r.cod) return { ok: false, text: `Delhivery delivers to ${pin} but NOT cash on delivery.` };
  return { ok: true, text: `Delhivery delivers to ${pin}${r.district ? ` (${r.district})` : ""}${cod ? " · COD ok" : ""}${r.oda ? " · remote area, may take longer" : ""}.` };
}
