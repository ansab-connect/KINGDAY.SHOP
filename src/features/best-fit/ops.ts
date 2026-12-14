"use server";

import { refresh, updateTag } from "next/cache";
import { CATALOG_TAG } from "@/features/catalog/cache-tags";
import { BEST_FIT_SITE_TAG } from "@/features/best-fit/site-config";
import { getCurrentUser } from "@/features/auth/session";
import { queuePushDispatch } from "@/features/push/send";
import { queueJobWhatsApp } from "@/features/alerts/job-alert";
import { isSupabaseConfigured } from "@/lib/env";
import { geocodePin } from "@/lib/geocode";
import { optimiseRoute, roadDistance, routingProvider, type Point } from "@/lib/routing";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * One server action for the Service Management / BEST FIT / Accounts screens.
 * Every operation is whitelisted here; the database enforces who may do it
 * (RLS + security-definer functions), validates the numbers and writes the audit log.
 */
export type OpResult = { ok: true; message?: string; data?: unknown } | { ok: false; error: string };
type V = Record<string, unknown>;

type TableOp = { table: string; cols: string[]; key?: string };
const TABLES: Record<string, TableOp> = {
  centre: { table: "service_centres", cols: ["name", "address", "town", "latitude", "longitude", "phone", "whatsapp", "maps_url", "email", "working_hours", "sort_order", "is_active"] },
  mode: { table: "service_modes", key: "slug", cols: ["slug", "title", "title_ml", "description", "icon", "kind", "sort_order", "is_active"] },
  slab: { table: "inspection_slabs", cols: ["code", "min_km", "max_km", "rate_paise", "description", "effective_from", "effective_to", "is_active"] },
  payslab: { table: "technician_payment_slabs", cols: ["name", "mode", "min_km", "max_km", "fixed_paise", "per_km_paise", "scope", "technician_id", "group_id", "description", "effective_from", "effective_to", "is_active"] },
  charge: { table: "service_charge_settings", cols: ["name", "amount_paise", "technician_pct", "company_pct", "effective_from", "effective_to", "is_active"] },
  group: { table: "technician_groups", cols: ["name", "kind", "leader_id", "service_area", "skills", "notes", "is_active"] },
  member: { table: "technician_group_members", cols: ["group_id", "user_id"], key: "*" },
  centrestaff: { table: "service_centre_staff", cols: ["centre_id", "user_id"], key: "*" },
  techsettings: { table: "technician_settings", key: "user_id", cols: ["user_id", "skills", "service_areas", "max_daily_tasks", "is_available", "base_latitude", "base_longitude"] },
  route: { table: "route_plans", cols: ["notes", "plan_date"] },
  coupon: { table: "coupons", cols: ["code", "description", "type", "value", "min_order_value", "max_discount", "expires_at", "usage_limit", "per_customer_limit", "is_active"] },
  warranty: { table: "warranties", cols: ["name", "warranty_type", "coverage", "duration_months", "description", "sort_order", "is_active"] },
  warrantycat: { table: "warranty_categories", cols: ["warranty_id", "category_id"], key: "*" },
  warrantybrand: { table: "warranty_brands", cols: ["warranty_id", "brand_id"], key: "*" },
};

type RpcOp = { fn: string; args: (v: V) => V; push?: boolean; ok?: string };
const RPCS: Record<string, RpcOp> = {
  "setting.save": { fn: "save_best_fit_setting", args: (v) => ({ p_key: v.key, p_value: v.value }) },
  "distance.clear": { fn: "clear_booking_distance", args: (v) => ({ p_booking: v.booking_id, p_kind: v.kind }), ok: "Distance deleted." },
  "distance.history.delete": { fn: "delete_distance_history", args: (v) => ({ p_id: Number(v.id) }), ok: "Deleted." },
  "distance.verify": { fn: "set_verified_distance", args: (v) => ({ p_booking: v.booking_id, p_km: v.km, p_reason: v.reason ?? null }) },
  "preinvoice.create": { fn: "create_inspection_pre_invoice", args: (v) => ({ p_booking: v.booking_id }), push: true, ok: "Pre-invoice created." },
  "preinvoice.void": { fn: "void_inspection_pre_invoice", args: (v) => ({ p_id: v.id, p_reason: v.reason }) },
  "payment.record": { fn: "record_service_payment", args: (v) => ({ p: v }), push: true, ok: "Payment recorded." },
  "wo.assign": { fn: "assign_work_order", args: (v) => ({ p: v }), push: true, ok: "Work order created." },
  "wo.schedule": { fn: "schedule_work_order", args: (v) => ({ p_id: v.id, p_date: v.scheduled_date, p_slot: v.scheduled_slot ?? null }), push: true },
  "route.review": { fn: "review_route_plan", args: (v) => ({ p_id: v.id, p_action: v.action }), push: true },
  "rule.save": { fn: "save_commission_rule", args: (v) => ({ p: v }), ok: "Commission rule saved." },
  "rule.active": { fn: "set_commission_rule_active", args: (v) => ({ p_id: v.id, p_active: v.active }) },
  "earnings.finalize": { fn: "finalize_service_earnings", args: (v) => ({ p_invoice: v.invoice_id, p_custom_travel: v.custom_travel_paise ?? null }), push: true, ok: "Earnings finalised and assigned." },
  "earnings.reverse": { fn: "reverse_service_earnings", args: (v) => ({ p_invoice: v.invoice_id, p_reason: v.reason }), push: true, ok: "Earnings reversed." },
  claim: { fn: "claim_technician_invoice", args: (v) => ({ p_id: v.id }), push: true, ok: "Claimed. Your wallet is credited." },
  payout: { fn: "record_staff_payout", args: (v) => ({ p: v }), push: true, ok: "Payout recorded." },
  "reclaim.save": { fn: "save_reclaim", args: (v) => ({ p: v }), push: true, ok: "Reclaim saved." },
  "reclaim.review": { fn: "review_reclaim", args: (v) => ({ p_id: v.id, p_decision: v.decision, p_amount: v.amount_paise ?? null, p_note: v.note ?? null }), push: true },
  "reclaim.pay": { fn: "mark_reclaim_paid", args: (v) => ({ p_id: v.id, p_method: v.method, p_reference: v.reference ?? null }), push: true },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function message(e: { code?: string; message: string }): string {
  // Messages raised by our own functions/triggers are written for people; show them.
  if (["P0001", "22023", "23514", "42501", "23505", "P0002"].includes(e.code ?? "")) {
    if (e.code === "42501" && /row-level security|permission denied/i.test(e.message)) return "You don't have permission to do that.";
    if (e.code === "23505" && /duplicate key/i.test(e.message)) return "That already exists.";
    if (e.code === "23514" && /violates check constraint/i.test(e.message)) return "Some values aren't allowed. Check the numbers and dates.";
    return e.message.replace(/^ERROR:\s*/, "");
  }
  if (e.code === "23503") return "This record is in use. Deactivate it instead of deleting.";
  return "Couldn't save. Please try again.";
}

const pick = (v: V, cols: string[]) => Object.fromEntries(cols.filter((c) => c in v).map((c) => [c, v[c] === "" ? null : v[c]]));

export async function runOp(op: string, values: V): Promise<OpResult> {
  if (!isSupabaseConfigured) return { ok: false, error: "The database isn't connected." };
  const me = await getCurrentUser();
  if (!me) return { ok: false, error: "Please sign in again." };
  const supabase = await createClient();
  const v = values ?? {};

  // ---- generic table writes: "<name>.create" | "<name>.update" | "<name>.delete"
  const [name, action] = op.split(".");
  const t = TABLES[name];
  // Coupons: code in capitals; a fixed coupon's value is typed in rupees and stored in paise.
  if (name === "coupon" && action !== "delete") {
    if (typeof v.code === "string") v.code = v.code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (v.type === "fixed" && typeof v.value === "number") v.value = Math.round(v.value * 100);
    if (v.min_order_value == null) v.min_order_value = 0;
  }
  if (t && ["create", "update", "delete"].includes(action)) {
    const key = t.key ?? "id";
    // Link tables ("*"): the row is identified by all its columns, and can only be added or removed.
    if (key === "*") {
      if (!t.cols.every((c) => typeof v[c] === "string" && UUID.test(v[c] as string))) return { ok: false, error: "Choose who to add." };
      let q;
      if (action === "create") q = await supabase.from(t.table).insert(pick(v, t.cols));
      else if (action === "delete") {
        let d = supabase.from(t.table).delete();
        for (const c of t.cols) d = d.eq(c, v[c] as string);
        q = await d;
      } else return { ok: false, error: "Unknown action." };
      if (q.error) return { ok: false, error: message(q.error) };
      if (name.startsWith("warranty")) updateTag(CATALOG_TAG);
      if (name === "centre") updateTag(BEST_FIT_SITE_TAG);
      refresh();
      return { ok: true, message: action === "delete" ? "Removed." : "Added." };
    }
    if (action !== "create" && (typeof v[key] !== "string" || !v[key])) return { ok: false, error: "Missing record." };
    if (key === "id" && action !== "create" && !UUID.test(String(v.id))) return { ok: false, error: "Invalid record." };
    let res;
    if (action === "create") res = await supabase.from(t.table).insert(pick(v, t.cols));
    else if (action === "update") res = await supabase.from(t.table).update(pick(v, t.cols.filter((c) => c !== key))).eq(key, v[key] as string);
    else res = await supabase.from(t.table).delete().eq(key, v[key] as string);
    if (res.error) return { ok: false, error: message(res.error) };
    if (name.startsWith("warranty")) updateTag(CATALOG_TAG);
      if (name === "centre") updateTag(BEST_FIT_SITE_TAG);
    refresh();
    return { ok: true, message: action === "delete" ? "Deleted." : "Saved." };
  }
  if (op === "techsettings.upsert") {
    const { error } = await supabase.from("technician_settings").upsert(pick(v, TABLES.techsettings.cols));
    if (error) return { ok: false, error: message(error) };
    refresh();
    return { ok: true, message: "Saved." };
  }

  // ---- road distance from the configured provider (never invented)
  if (op === "distance.estimate") {
    const booking = String(v.booking_id ?? "");
    if (!UUID.test(booking)) return { ok: false, error: "Invalid booking." };
    const [{ data: b }, base] = await Promise.all([
      supabase.from("service_bookings").select("latitude, longitude, pin_code, town").eq("id", booking).maybeSingle(),
      baseLocation(),
    ]);
    const bk = b as { latitude: number | null; longitude: number | null; pin_code: string | null; town: string | null } | null;
    const byPin = (!bk?.latitude || !bk.longitude) && bk?.pin_code ? await geocodePin(bk.pin_code, bk.town ?? "") : null;
    if (byPin && bk) Object.assign(bk, { latitude: byPin.lat, longitude: byPin.lng });
    if (!bk?.latitude || !bk.longitude) return { ok: false, error: "No map location or PIN code from the customer. Enter the verified distance manually." };
    if (!base) return { ok: false, error: "Set the exact KING DAY base coordinates in Service Configuration first." };
    const r = await roadDistance(base, { lat: bk.latitude, lng: bk.longitude });
    if (!r.ok) return { ok: false, error: r.message };
    const { error } = await supabase.rpc("set_estimated_distance", { p_booking: booking, p_km: r.km, p_source: routingProvider });
    if (error) return { ok: false, error: message(error) };
    refresh();
    return { ok: true, message: `Estimated road distance${byPin ? ` (from PIN ${bk.pin_code})` : ""}: ${r.km} km (about ${r.minutes} min).` };
  }

  // ---- edit km after a pre-invoice exists: void the unpaid pre-invoice, save the new km, re-issue it
  if (op === "distance.change") {
    const booking = String(v.booking_id ?? "");
    const kmNew = Number(v.km);
    const reason = String(v.reason ?? "").trim();
    if (!UUID.test(booking)) return { ok: false, error: "Invalid booking." };
    if (!(kmNew >= 0 && kmNew <= 2000)) return { ok: false, error: "Enter a valid distance." };
    const { data: open } = await supabase.from("inspection_pre_invoices").select("id, amount_paid").eq("booking_id", booking).eq("status", "issued").maybeSingle();
    const pi = open as { id: string; amount_paid: number } | null;
    if (pi?.amount_paid) return { ok: false, error: "The customer already paid this pre-invoice, so the distance can't be changed here. Record a refund or adjust it on the final invoice." };
    if (pi) {
      const { error } = await supabase.rpc("void_inspection_pre_invoice", { p_id: pi.id, p_reason: `Distance changed to ${kmNew} km${reason ? `: ${reason}` : ""}` });
      if (error) return { ok: false, error: message(error) };
    }
    const { error: e2 } = await supabase.rpc("set_verified_distance", { p_booking: booking, p_km: kmNew, p_reason: reason });
    if (e2) return { ok: false, error: message(e2) };
    if (pi) {
      const { error: e3 } = await supabase.rpc("create_inspection_pre_invoice", { p_booking: booking });
      if (e3) return { ok: false, error: `Distance saved, but the new pre-invoice failed: ${message(e3)}. Create it again from the booking.` };
    }
    refresh();
    return { ok: true, message: pi ? `Distance changed to ${kmNew} km and a new pre-invoice was issued.` : `Distance changed to ${kmNew} km.` };
  }

  // ---- one-way / two-way travel (0070): void the unpaid pre-invoice, save, re-issue it
  if (op === "trip.set") {
    const booking = String(v.booking_id ?? "");
    const ways = Number(v.ways) === 2 ? 2 : 1;
    if (!UUID.test(booking)) return { ok: false, error: "Invalid booking." };
    const { data: open } = await supabase.from("inspection_pre_invoices").select("id, amount_paid").eq("booking_id", booking).eq("status", "issued").maybeSingle();
    const pi = open as { id: string; amount_paid: number } | null;
    if (pi?.amount_paid) return { ok: false, error: "The customer already paid this pre-invoice, so the trip can't be changed here." };
    const { error: e1 } = await supabase.rpc("set_trip_ways", { p_booking: booking, p_ways: ways });
    if (e1) return { ok: false, error: /set_trip_ways|trip_ways/.test(e1.message) ? "Database update 0070 is not applied yet." : message(e1) };
    if (pi) {
      const { error } = await supabase.rpc("void_inspection_pre_invoice", { p_id: pi.id, p_reason: ways === 2 ? "Changed to two-way" : "Changed to one-way" });
      if (error) return { ok: false, error: message(error) };
      const { error: e3 } = await supabase.rpc("create_inspection_pre_invoice", { p_booking: booking });
      if (e3) return { ok: false, error: `Saved, but the new pre-invoice failed: ${message(e3)}. Create it again from the booking.` };
    }
    refresh();
    return { ok: true, message: `${ways === 2 ? "Two-way" : "One-way"} saved${pi ? " and a new pre-invoice was issued" : ""}.` };
  }

  // ---- manual estimated km (when the map/PIN estimate is wrong)
  if (op === "distance.estimate.set") {
    const booking = String(v.booking_id ?? "");
    const kmNew = Number(v.km);
    if (!UUID.test(booking) || !(kmNew >= 0 && kmNew <= 2000)) return { ok: false, error: "Enter a valid distance." };
    const { error } = await supabase.rpc("set_estimated_distance", { p_booking: booking, p_km: kmNew, p_source: "Entered by staff" });
    if (error) return { ok: false, error: message(error) };
    refresh();
    return { ok: true, message: `Estimated distance set to ${kmNew} km.` };
  }

  // ---- route plan: stops in the optimised order, legs from the provider
  if (op === "route.build") return buildRoute(v);

  if (op === "setting.save" && v.key === "best_fit.company") {
    const { error } = await supabase.rpc("save_best_fit_setting", { p_key: "best_fit.company", p_value: v.value });
    if (error) return { ok: false, error: message(error) };
    updateTag("company");
    refresh();
    return { ok: true, message: "Company details saved. The website and new invoices use them now." };
  }

  const rpc = RPCS[op];
  if (!rpc) return { ok: false, error: "Unknown action." };
  const { data, error } = await supabase.rpc(rpc.fn, rpc.args(v));
  if (error) return { ok: false, error: message(error) };
  if (rpc.push) queuePushDispatch();
  // Work order assigned to a technician: WhatsApp to their mobile.
  if (op === "wo.assign" && typeof v.technician_id === "string" && typeof v.booking_id === "string") queueJobWhatsApp(v.booking_id, v.technician_id);
  refresh();
  return { ok: true, message: rpc.ok ?? (typeof data === "string" ? `Done: ${data}` : "Saved."), data };
}

async function baseLocation(): Promise<Point | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("store_settings").select("value").eq("key", "best_fit.base_location").maybeSingle();
  const b = (data as { value: { lat: number | null; lng: number | null } } | null)?.value;
  return b?.lat != null && b?.lng != null ? { lat: Number(b.lat), lng: Number(b.lng) } : null;
}

async function buildRoute(v: V): Promise<OpResult> {
  const supabase = await createClient();
  const ids = (Array.isArray(v.booking_ids) ? v.booking_ids : []).map(String).filter((x) => UUID.test(x));
  if (!ids.length) return { ok: false, error: "Choose at least one booking." };
  if (ids.length > 30) return { ok: false, error: "A route can have up to 30 stops." };
  const tech = typeof v.technician_id === "string" && UUID.test(v.technician_id) ? v.technician_id : null;
  const group = typeof v.group_id === "string" && UUID.test(v.group_id) ? v.group_id : null;
  if (!tech && !group) return { ok: false, error: "Choose a technician or a group." };
  const date = typeof v.plan_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v.plan_date) ? v.plan_date : null;
  if (!date) return { ok: false, error: "Choose the route date." };

  const { data } = await supabase
    .from("service_bookings")
    .select("id, booking_code, customer_name, address, town, latitude, longitude, work_orders(id, status)")
    .in("id", ids);
  const rows = (data ?? []) as { id: string; booking_code: string; customer_name: string; address: string | null; town: string | null; latitude: number | null; longitude: number | null; work_orders: { id: string; status: string }[] }[];
  const mapped = rows.filter((r) => r.latitude != null && r.longitude != null);
  const base = await baseLocation();

  let stops = rows.map((r, i) => ({ booking_id: r.id, booking_code: r.booking_code, work_order_id: r.work_orders?.find((w) => !["cancelled", "reassigned"].includes(w.status))?.id ?? null, seq: i + 1, label: `${r.customer_name} · ${r.town ?? r.address ?? ""}`.slice(0, 160), lat: r.latitude, lng: r.longitude, leg_km: null as number | null, leg_minutes: null as number | null }));
  let total: { km: number | null; minutes: number | null; provider: string | null; geometry: unknown } = { km: null, minutes: null, provider: null, geometry: null };
  let note = "Saved as a draft. No routing provider is configured, so distances and the stop order were not calculated.";
  if (base && mapped.length === rows.length) {
    const r = await optimiseRoute(base, mapped.map((m) => ({ lat: m.latitude as number, lng: m.longitude as number })));
    if (r.ok) {
      stops = r.order.map((idx, i) => ({ ...stops[idx], seq: i + 1, leg_km: r.legs[i]?.km ?? null, leg_minutes: r.legs[i]?.minutes ?? null }));
      total = { km: r.km, minutes: r.minutes, provider: routingProvider, geometry: r.geometry };
      note = `Draft saved: ${r.km} km, about ${r.minutes} min, stops in optimised order.`;
    } else note = `Draft saved without distances: ${r.message}`;
  } else if (!base) note = "Draft saved without distances: set the base coordinates in Service Configuration.";
  else note = "Draft saved without distances: some bookings have no map location.";

  const row = {
    plan_date: date, technician_id: tech, group_id: group, stops, total_km: total.km, total_minutes: total.minutes,
    provider: total.provider, geometry: total.geometry, notes: typeof v.notes === "string" ? v.notes.slice(0, 500) || null : null,
    start_label: "KING DAY base", start_lat: base?.lat ?? null, start_lng: base?.lng ?? null,
  };
  let { error } = await supabase.from("route_plans").insert(row);
  // Table grants missing on the live database: the server saves it after checking the BEST FIT edit permission itself.
  if (error?.code === "42501") {
    const me = await getCurrentUser();
    const { data: allowed } = await supabase.rpc("my_permissions");
    const okEdit = ((allowed ?? []) as { module: string; actions: string[] }[]).some((p) => p.module === "best_fit" && p.actions.includes("edit"));
    if (me && okEdit) ({ error } = await createAdminClient().from("route_plans").insert({ ...row, status: "draft", created_by: me.id }));
  }
  if (error) return { ok: false, error: message(error) };

  // Optional: create the work orders for every stop (admin's explicit choice, never automatic).
  if (v.assign === true && tech) {
    for (const s of stops) {
      const { error: e } = await supabase.rpc("assign_work_order", { p: { booking_id: s.booking_id, technician_id: tech, group_id: group, scheduled_date: date } });
      if (e) return { ok: false, error: `Route saved, but ${s.booking_code}: ${message(e)}` };
    }
    queuePushDispatch();
  }
  refresh();
  return { ok: true, message: note };
}
