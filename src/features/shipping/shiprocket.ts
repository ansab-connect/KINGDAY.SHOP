import "server-only";
import { readPickups, readRates, readSrTrack, type SrPickup, type SrRate } from "./shiprocket-payload";
import type { TrackInfo } from "./delhivery-payload";

/**
 * Shiprocket API client (server only), https://apiv2.shiprocket.in/v1/external.
 * Env: SHIPROCKET_EMAIL / SHIPROCKET_PASSWORD = an API user (Shiprocket → Settings → API → Configure).
 * The login token lasts 10 days; it is kept in memory for 9 and never sent to the browser or logged.
 */
const BASE = "https://apiv2.shiprocket.in/v1/external";

export function shiprocketMissing(): string | null {
  if (!(process.env.SHIPROCKET_EMAIL ?? "").trim() || !(process.env.SHIPROCKET_PASSWORD ?? "").trim())
    return "Shiprocket is not set up: add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD (Shiprocket API user) in Vercel and redeploy.";
  return null;
}

let cached: { token: string; until: number } | null = null;
/** After a failed login, don't try again with the same email/password for 30 minutes:
 *  Shiprocket blocks the API user after a few wrong attempts. */
let failed: { key: string; message: string; until: number } | null = null;

async function token(fresh = false): Promise<string> {
  if (!fresh && cached && cached.until > Date.now()) return cached.token;
  const key = `${process.env.SHIPROCKET_EMAIL ?? ""}\u0000${(process.env.SHIPROCKET_PASSWORD ?? "").length}:${process.env.SHIPROCKET_PASSWORD ?? ""}`;
  if (failed && failed.key === key && failed.until > Date.now()) throw new Error(failed.message);
  const res = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: (process.env.SHIPROCKET_EMAIL ?? "").trim(), password: (process.env.SHIPROCKET_PASSWORD ?? "").trim() }),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const b = (await res.json().catch(() => ({}))) as { token?: string; message?: string };
  if (!res.ok || !b.token) {
    const message = `Shiprocket login failed${b.message ? `: ${b.message.replace(/\.+$/, "")}` : ""}. Check the API user email/password in Vercel (no retry for 30 min).`;
    failed = { key, message, until: Date.now() + 30 * 60 * 1000 };
    throw new Error(message);
  }
  failed = null;
  cached = { token: b.token, until: Date.now() + 9 * 24 * 3600 * 1000 };
  return b.token;
}

async function call(path: string, init: RequestInit = {}, retried = false): Promise<{ status: number; body: unknown }> {
  const t = await token();
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}`, ...(init.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
  if (res.status === 401 && !retried) {
    cached = null;
    return call(path, init, true);
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = { message: text.slice(0, 300) };
  }
  return { status: res.status, body };
}

function errText(body: unknown, status: number): string {
  const b = (body ?? {}) as Record<string, unknown>;
  const errs = b.errors && typeof b.errors === "object" ? Object.values(b.errors as Record<string, unknown>).flat().join(" ") : "";
  return String(b.message || errs || `HTTP ${status}`).slice(0, 300);
}

export async function srPickups(): Promise<SrPickup[] | { error: string }> {
  try {
    const r = await call("/settings/company/pickup");
    return r.status < 400 ? readPickups(r.body) : { error: errText(r.body, r.status) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't reach Shiprocket." };
  }
}

export async function srRates(o: { pickupPin: string; deliveryPin: string; weightKg: number; cod: boolean; codAmount: number; lengthCm: number; widthCm: number; heightCm: number }): Promise<{ rates: SrRate[]; recommended: number | null } | { error: string }> {
  const q = new URLSearchParams({
    pickup_postcode: o.pickupPin,
    delivery_postcode: o.deliveryPin,
    weight: String(Math.max(0.05, o.weightKg)),
    cod: o.cod ? "1" : "0",
    length: String(o.lengthCm),
    breadth: String(o.widthCm),
    height: String(o.heightCm),
    declared_value: String(Math.round(o.codAmount) || 1),
  });
  try {
    const r = await call(`/courier/serviceability/?${q}`);
    if (r.status >= 400) return { error: errText(r.body, r.status) };
    const out = readRates(r.body);
    return out.rates.length ? out : { error: "No Shiprocket courier serves this PIN." };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't reach Shiprocket." };
  }
}

/** Create the order, assign the AWB (chosen courier) and request pickup. */
export async function srBook(order: object, courierId: number | null): Promise<{ ok: true; orderId: number; shipmentId: number; awb: string; courier: string; pickupNote: string } | { ok: false; error: string; orderId?: number }> {
  try {
    const c = await call("/orders/create/adhoc", { method: "POST", body: JSON.stringify(order) });
    const cb = (c.body ?? {}) as Record<string, unknown>;
    const orderId = Number(cb.order_id) || 0;
    const shipmentId = Number(cb.shipment_id) || 0;
    if (c.status >= 400 || !shipmentId) return { ok: false, error: errText(c.body, c.status) };
    const a = await call("/courier/assign/awb", { method: "POST", body: JSON.stringify({ shipment_id: shipmentId, ...(courierId ? { courier_id: courierId } : {}) }) });
    const ad = ((a.body as { response?: { data?: Record<string, unknown> } } | null)?.response?.data ?? {}) as Record<string, unknown>;
    const awb = String(ad.awb_code ?? "");
    if (a.status >= 400 || !awb) return { ok: false, orderId, error: `Order created in Shiprocket (#${orderId}) but no AWB: ${errText(a.body, a.status)}` };
    const p = await call("/courier/generate/pickup", { method: "POST", body: JSON.stringify({ shipment_id: [shipmentId] }) });
    const pickupNote = p.status < 400 ? "Pickup requested." : `Pickup not requested yet (${errText(p.body, p.status)}); request it on Shiprocket.`;
    return { ok: true, orderId, shipmentId, awb, courier: String(ad.courier_name ?? "Shiprocket"), pickupNote };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't reach Shiprocket." };
  }
}

export async function srLabel(shipmentId: number): Promise<{ url: string } | { error: string }> {
  try {
    const r = await call("/courier/generate/label", { method: "POST", body: JSON.stringify({ shipment_id: [shipmentId] }) });
    const url = String((r.body as { label_url?: string } | null)?.label_url ?? "");
    return url.startsWith("https://") ? { url } : { error: errText(r.body, r.status) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't reach Shiprocket." };
  }
}

export async function srTrack(awb: string): Promise<TrackInfo | null> {
  if (shiprocketMissing()) return null;
  try {
    const r = await call(`/courier/track/awb/${encodeURIComponent(awb)}`);
    return r.status < 400 ? readSrTrack(r.body) : null;
  } catch {
    return null;
  }
}

export async function srCancel(orderId: number): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await call("/orders/cancel", { method: "POST", body: JSON.stringify({ ids: [orderId] }) });
    return r.status < 400 ? { ok: true } : { ok: false, error: errText(r.body, r.status) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't reach Shiprocket." };
  }
}
