import "server-only";
import { readChargeResponse, readCreateResponse, readPincodeResponse, readTrackResponse, type ChargeEstimate, type CreateResult, type Serviceability, type TrackInfo } from "./delhivery-payload";

/**
 * Delhivery B2C API client (server only). The token is never sent to the browser or logged.
 * Env:
 *   DELHIVERY_API_TOKEN        – API token from Delhivery (test token for staging, live token for production)
 *   DELHIVERY_ENV              – "production" for live; anything else = staging (test)
 *   DELHIVERY_PICKUP_LOCATION  – warehouse name exactly as registered in Delhivery (case sensitive)
 *   DELHIVERY_SHIPPING_MODE    – optional, "Surface" (default) or "Express"
 */
export function delhiveryConfig() {
  const token = (process.env.DELHIVERY_API_TOKEN ?? "").trim();
  const production = (process.env.DELHIVERY_ENV ?? "").trim().toLowerCase() === "production";
  return {
    token,
    production,
    base: production ? "https://track.delhivery.com" : "https://staging-express.delhivery.com",
    pickupLocation: (process.env.DELHIVERY_PICKUP_LOCATION ?? "").trim(),
    shippingMode: (process.env.DELHIVERY_SHIPPING_MODE ?? "").trim().toLowerCase() === "express" ? ("Express" as const) : ("Surface" as const),
  };
}

export function delhiveryMissing(): string | null {
  const c = delhiveryConfig();
  if (!c.token) return "Delhivery is not set up: add DELHIVERY_API_TOKEN in Vercel (Settings → Environment Variables) and redeploy.";
  if (!c.pickupLocation) return "Delhivery is not set up: add DELHIVERY_PICKUP_LOCATION (your warehouse name exactly as in Delhivery) in Vercel and redeploy.";
  return null;
}

async function call(path: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> {
  const c = delhiveryConfig();
  const res = await fetch(`${c.base}${path}`, {
    ...init,
    headers: { Authorization: `Token ${c.token}`, Accept: "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = { rmk: text.slice(0, 300) };
  }
  return { status: res.status, body };
}

/** Pincode serviceability: GET /c/api/pin-codes/json/?filter_codes=PIN */
export async function checkPincode(pin: string): Promise<Serviceability | { error: string }> {
  if (!/^\d{6}$/.test(pin)) return { error: "PIN code must be 6 digits." };
  try {
    const r = await call(`/c/api/pin-codes/json/?filter_codes=${pin}`);
    if (r.status === 401 || r.status === 403) return { error: "Delhivery refused the API token. Check DELHIVERY_API_TOKEN and DELHIVERY_ENV." };
    if (r.status >= 400) return { error: `Delhivery pincode check failed (HTTP ${r.status}).` };
    return readPincodeResponse(r.body);
  } catch {
    return { error: "Couldn't reach Delhivery. Try again." };
  }
}

/** Create (manifest) the shipment: POST /api/cmu/create.json with body `format=json&data=<json>`. */
export async function createShipment(payload: object): Promise<CreateResult> {
  try {
    const r = await call("/api/cmu/create.json", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: `format=json&data=${JSON.stringify(payload)}`,
    });
    if (r.status === 401 || r.status === 403) return { ok: false, error: "Delhivery refused the API token. Check DELHIVERY_API_TOKEN and DELHIVERY_ENV." };
    return readCreateResponse(r.body);
  } catch {
    return { ok: false, error: "Couldn't reach Delhivery. Check on the Delhivery panel before trying again, so the order is not booked twice." };
  }
}

/** Shipping label: GET /api/p/packing_slip?wbns=AWB&pdf=true. Returns a PDF link when Delhivery gives one. */
export async function labelLink(waybill: string): Promise<{ url: string } | { error: string }> {
  try {
    const r = await call(`/api/p/packing_slip?wbns=${encodeURIComponent(waybill)}&pdf=true`);
    if (r.status >= 400) return { error: `Delhivery label request failed (HTTP ${r.status}).` };
    const pkg = ((r.body ?? {}) as { packages?: Record<string, unknown>[] }).packages?.[0];
    const url = pkg && typeof pkg.pdf_download_link === "string" ? pkg.pdf_download_link : "";
    if (/^https:\/\//.test(url)) return { url };
    return { error: "Delhivery did not return a label PDF. Download it from the Delhivery panel (Shipments → this AWB → Print label)." };
  } catch {
    return { error: "Couldn't reach Delhivery. Try again." };
  }
}

/** Tracking: GET /api/v1/packages/json/?waybill=AWB (token also as the `token` query, as in the docs). */
export async function trackWaybill(waybill: string): Promise<TrackInfo | null> {
  const c = delhiveryConfig();
  if (!c.token || !/^[A-Za-z0-9]{6,30}$/.test(waybill)) return null;
  try {
    const r = await call(`/api/v1/packages/json/?waybill=${encodeURIComponent(waybill)}&token=${encodeURIComponent(c.token)}`);
    return r.status < 400 ? readTrackResponse(r.body) : null;
  } catch {
    return null;
  }
}

/**
 * Approximate shipping charge: GET /api/kinko/v1/invoice/charges/.json (md, cgm, o_pin, d_pin, ss).
 * pt / cod are Delhivery One's payment-type keys, so a COD order includes its COD charge.
 * Production gives the account's real rates; Delhivery limits this API to 40 calls a minute.
 */
export async function shippingCharge(o: { mode: "Surface" | "Express"; grams: number; originPin: string; destPin: string; cod: boolean; codAmount: number }): Promise<ChargeEstimate | { error: string }> {
  if (!/^\d{6}$/.test(o.originPin) || !/^\d{6}$/.test(o.destPin)) return { error: "Need the pickup and delivery PIN codes." };
  const q = new URLSearchParams({
    md: o.mode === "Express" ? "E" : "S",
    cgm: String(Math.max(1, Math.round(o.grams))),
    o_pin: o.originPin,
    d_pin: o.destPin,
    ss: "Delivered",
    pt: o.cod ? "COD" : "Pre-paid",
    ...(o.cod ? { cod: String(Math.round(o.codAmount)) } : {}),
  });
  try {
    const r = await call(`/api/kinko/v1/invoice/charges/.json?${q}`);
    if (r.status >= 400) return { error: `Delhivery rate check failed (HTTP ${r.status}).` };
    return readChargeResponse(r.body, o.grams) ?? { error: "Delhivery gave no rate for this route." };
  } catch {
    return { error: "Couldn't reach Delhivery for the rate." };
  }
}

/** PIN of the pickup warehouse (DELHIVERY_PICKUP_PIN), for rate checks. */
export function pickupPin(fallbackText: string): string {
  return (process.env.DELHIVERY_PICKUP_PIN ?? "").trim() || (fallbackText.match(/\b(\d{6})\b/)?.[1] ?? "");
}

export type WarehouseInput = { name: string; phone: string; email: string; address: string; city: string; state: string; pin: string };

/** Register a pickup location: POST /api/backend/clientwarehouse/create/ (return address = same place). */
export async function createWarehouse(w: WarehouseInput): Promise<{ ok: true } | { ok: false; error: string; exists: boolean }> {
  const body = {
    name: w.name, registered_name: w.name, phone: w.phone, email: w.email,
    address: w.address, city: w.city, pin: w.pin, country: "India",
    return_address: w.address, return_pin: w.pin, return_city: w.city, return_state: w.state, return_country: "India",
  };
  try {
    const r = await call("/api/backend/clientwarehouse/create/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const b = (r.body ?? {}) as Record<string, unknown>;
    const msg = [b.error, b.message, b.rmk, b.data && typeof b.data === "object" ? (b.data as Record<string, unknown>).message : null].filter((x) => typeof x === "string" && x).join(" ").slice(0, 300);
    if (r.status < 400 && b.success !== false) return { ok: true };
    return { ok: false, error: msg || `HTTP ${r.status}`, exists: /already exist/i.test(msg) };
  } catch {
    return { ok: false, error: "Couldn't reach Delhivery.", exists: false };
  }
}

/** Change a pickup location: POST /api/backend/clientwarehouse/edit/ (name, address, pin, phone). */
export async function editWarehouse(w: { name: string; address: string; pin: string; phone: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await call("/api/backend/clientwarehouse/edit/", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: w.name, registered_name: w.name, address: w.address, pin: w.pin, phone: w.phone }) });
    const b = (r.body ?? {}) as Record<string, unknown>;
    if (r.status < 400 && b.success !== false) return { ok: true };
    const msg = [b.error, b.message, b.rmk].filter((x) => typeof x === "string" && x).join(" ").slice(0, 300);
    return { ok: false, error: msg || `HTTP ${r.status}` };
  } catch {
    return { ok: false, error: "Couldn't reach Delhivery." };
  }
}

/** Cancel a shipment before pickup: POST /api/p/edit { waybill, cancellation: "true" }. */
export async function cancelWaybill(waybill: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const r = await call("/api/p/edit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ waybill, cancellation: "true" }) });
    const b = (r.body ?? {}) as Record<string, unknown>;
    const text = JSON.stringify(b).slice(0, 300);
    if (r.status < 400 && (b.status === true || b.status === "true" || /cancel/i.test(String(b.remark ?? b.remarks ?? "")))) return { ok: true };
    return { ok: false, error: String(b.remark ?? b.error ?? text) };
  } catch {
    return { ok: false, error: "Couldn't reach Delhivery." };
  }
}
