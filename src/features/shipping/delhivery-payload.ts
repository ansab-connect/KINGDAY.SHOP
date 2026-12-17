/**
 * Delhivery B2C (Express) helpers that need no network: build the order-creation
 * payload and read the API answers. Field names follow Delhivery's official docs:
 * https://delhivery-express-api-doc.readme.io/reference/order-creation-api
 * https://delhivery-express-api-doc.readme.io/reference/testcreate-order  (field list)
 * https://delhivery-express-api-doc.readme.io/reference/testpin-codes     (pincode check)
 */

export type PackageSize = { lengthCm: number | null; widthCm: number | null; heightCm: number | null; weightKg: number | null; type: string | null };

/** gst: the product carries GST (gst_rate > 0). Non-GST lines send no HSN / GSTIN. */
export type DelhiveryLine = { name: string; quantity: number; hsn: string | null; gst?: boolean; pkg: PackageSize };

export type DelhiveryOrderInput = {
  orderNumber: string;
  placedAt: string; // ISO
  customer: { name: string; phone: string; line1: string; line2: string; landmark: string; city: string; state: string; pin: string };
  cod: boolean;
  /** Paise. Order total and the amount the courier collects (COD). */
  grandTotal: number;
  codCollect: number;
  lines: DelhiveryLine[];
  /** Product description typed on the order page (else built from the lines). */
  productsDesc?: string;
  /** Box actually sent (cm / kg), after any change on the order page. */
  box: { lengthCm: number; widthCm: number; heightCm: number; weightKg: number };
  seller: { name: string; address: string; gstin: string; phone: string };
  pickupLocation: string;
  /** null = use the return address saved on the Delhivery warehouse (pickup location). */
  returnAddress: { name: string; address: string; city: string; state: string; pin: string; phone: string } | null;
  shippingMode: "Surface" | "Express";
};

/** Delhivery rejects &, #, %, ; and \ in text: replace them with safe text. */
export function clean(v: string, max = 200): string {
  return v
    .replace(/&/g, " and ")
    .replace(/[#%;\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/** Last 10 digits of an Indian phone number. */
export function phone10(v: string): string {
  const d = v.replace(/\D/g, "");
  return d.length > 10 ? d.slice(-10) : d;
}

/** First 6-digit PIN code in a text address, e.g. "... Kozhikode 673002". */
export function pinFromText(v: string): string {
  return v.match(/\b(\d{6})\b/)?.[1] ?? "";
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * One box for the whole order from the products' saved sizes:
 * one item = its own box; several = longest length, widest width, heights stacked,
 * weights added. Missing sizes give null so the owner fills them before sending.
 */
export function combineBox(lines: DelhiveryLine[]): { lengthCm: number | null; widthCm: number | null; heightCm: number | null; weightKg: number | null; missing: string[] } {
  const missing = lines.filter((l) => !l.pkg.lengthCm || !l.pkg.widthCm || !l.pkg.heightCm || !l.pkg.weightKg).map((l) => l.name);
  if (!lines.length || missing.length) return { lengthCm: null, widthCm: null, heightCm: null, weightKg: null, missing };
  let length = 0;
  let width = 0;
  let height = 0;
  let weight = 0;
  for (const l of lines) {
    const q = Math.max(1, l.quantity);
    length = Math.max(length, l.pkg.lengthCm!);
    width = Math.max(width, l.pkg.widthCm!);
    height += l.pkg.heightCm! * q;
    weight += l.pkg.weightKg! * q;
  }
  return { lengthCm: r1(length), widthCm: r1(width), heightCm: r1(height), weightKg: Math.round(weight * 1000) / 1000, missing: [] };
}

/** "YYYY-MM-DD HH:mm:ss" in India time (the docs' order_date format). */
export function istDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).formatToParts(new Date(iso));
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "00";
  return `${p("year")}-${p("month")}-${p("day")} ${p("hour") === "24" ? "00" : p("hour")}:${p("minute")}:${p("second")}`;
}

const rupees = (paise: number) => Math.round(paise) / 100;

/** The JSON object for POST /api/cmu/create.json (sent as `format=json&data=<json>`). */
export function buildCreatePayload(o: DelhiveryOrderInput) {
  const c = o.customer;
  const units = o.lines.reduce((n, l) => n + Math.max(1, l.quantity), 0);
  const desc = o.productsDesc?.trim() || o.lines.map((l) => `${l.quantity > 1 ? `${l.quantity} x ` : ""}${l.name}`).join(", ");
  const gstLines = o.lines.filter((l) => l.gst);
  const hsn = [...new Set(gstLines.map((l) => l.hsn).filter((h): h is string => Boolean(h)))].join(",");
  return {
    shipments: [
      {
        name: clean(c.name, 100),
        add: clean([c.line1, c.line2, c.landmark].filter(Boolean).join(", "), 400),
        pin: c.pin,
        city: clean(c.city, 60),
        state: clean(c.state, 60),
        country: "India",
        phone: phone10(c.phone),
        order: clean(o.orderNumber, 50),
        payment_mode: o.cod ? "COD" : "Prepaid",
        cod_amount: o.cod ? rupees(o.codCollect) : 0,
        total_amount: rupees(o.grandTotal),
        order_date: istDateTime(o.placedAt),
        products_desc: clean(desc, 300),
        ...(hsn ? { hsn_code: hsn } : {}),
        quantity: String(units),
        seller_name: clean(o.seller.name, 100),
        seller_add: clean(o.seller.address, 300),
        seller_inv: clean(o.orderNumber, 50),
        ...(gstLines.length && o.seller.gstin ? { seller_gst_tin: o.seller.gstin } : {}),
        // Delhivery: weight in grams; sizes in cm.
        weight: Math.max(1, Math.round(o.box.weightKg * 1000)),
        shipment_length: o.box.lengthCm,
        shipment_width: o.box.widthCm,
        shipment_height: o.box.heightCm,
        shipping_mode: o.shippingMode,
        address_type: "home",
        ...(o.returnAddress
          ? {
              return_name: clean(o.returnAddress.name, 100),
              return_add: clean(o.returnAddress.address, 300),
              return_city: clean(o.returnAddress.city, 60),
              return_state: clean(o.returnAddress.state, 60),
              return_pin: o.returnAddress.pin,
              return_phone: phone10(o.returnAddress.phone),
              return_country: "India",
            }
          : {}),
      },
    ],
    pickup_location: { name: o.pickupLocation },
  };
}

export type CreateResult = { ok: true; waybill: string } | { ok: false; error: string };

/** Read the create.json answer: success + packages[0].waybill, else the remarks. */
export function readCreateResponse(body: unknown): CreateResult {
  const b = (body ?? {}) as { success?: boolean; rmk?: string; packages?: { status?: string; waybill?: string; remarks?: string | string[] }[] };
  const pkg = b.packages?.[0];
  const remarks = pkg?.remarks ? (Array.isArray(pkg.remarks) ? pkg.remarks.filter(Boolean).join("; ") : String(pkg.remarks)) : "";
  if (b.success === true && pkg?.waybill && (!pkg.status || /success/i.test(pkg.status))) return { ok: true, waybill: String(pkg.waybill) };
  return { ok: false, error: remarks || b.rmk || "Delhivery did not create the shipment." };
}

export type Serviceability = { serviceable: boolean; prepaid: boolean; cod: boolean; pickup: boolean; oda: boolean; district: string };

/** Read GET /c/api/pin-codes/json/?filter_codes=PIN. Empty delivery_codes = not serviceable. */
export function readPincodeResponse(body: unknown): Serviceability {
  const b = (body ?? {}) as { delivery_codes?: { postal_code?: Record<string, unknown> }[] };
  const pc = b.delivery_codes?.[0]?.postal_code;
  if (!pc) return { serviceable: false, prepaid: false, cod: false, pickup: false, oda: false, district: "" };
  const y = (k: string) => String(pc[k] ?? "").toUpperCase() === "Y";
  const prepaid = y("pre_paid");
  const cod = y("cod");
  return { serviceable: prepaid || cod, prepaid, cod, pickup: y("pickup"), oda: y("is_oda"), district: String(pc.district ?? "") };
}

/** Public tracking page for a waybill. */
export function trackingUrl(waybill: string): string {
  void waybill;
  // delhivery.com has no per-AWB link (checked 2026-12-16); its tracking page takes the AWB typed in.
  return "https://www.delhivery.com/tracking";
}

export type TrackScan = { at: string; status: string; location: string; note: string };
export type TrackInfo = { status: string; statusType: string; location: string; at: string; scans: TrackScan[] };

/** Read GET /api/v1/packages/json/?waybill=AWB → ShipmentData[0].Shipment (Status + Scans[].ScanDetail). */
export function readTrackResponse(body: unknown): TrackInfo | null {
  const b = (body ?? {}) as { ShipmentData?: { Shipment?: Record<string, unknown> }[] };
  const s = b.ShipmentData?.[0]?.Shipment;
  if (!s) return null;
  const st = (s.Status ?? {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : v === null || v === undefined ? "" : String(v));
  const scans = (Array.isArray(s.Scans) ? s.Scans : [])
    .map((x) => ((x ?? {}) as { ScanDetail?: Record<string, unknown> }).ScanDetail ?? {})
    .map((d) => ({ at: str(d.ScanDateTime ?? d.StatusDateTime), status: str(d.Scan), location: str(d.ScannedLocation), note: str(d.Instructions) }))
    .filter((d) => d.status || d.note)
    .sort((x, y) => y.at.localeCompare(x.at));
  return { status: str(st.Status), statusType: str(st.StatusType), location: str(st.StatusLocation), at: str(st.StatusDateTime), scans };
}

export type ChargeEstimate = { total: number; gross: number; cod: number; zone: string; chargedWeightG: number; sentWeightG: number };

/** Chargeable weight (g): the higher of dead weight and volumetric weight (L×W×H ÷ 5000, in kg). */
export function chargeableGrams(box: { lengthCm: number; widthCm: number; heightCm: number; weightKg: number }): number {
  const vol = (box.lengthCm * box.widthCm * box.heightCm) / 5000;
  return Math.max(1, Math.round(Math.max(box.weightKg, vol) * 1000));
}

/** Read GET /api/kinko/v1/invoice/charges/.json → [ { total_amount, gross_amount, charge_COD, zone, charged_weight } ]. Rupees. */
export function readChargeResponse(body: unknown, sentWeightG: number): ChargeEstimate | null {
  const row = (Array.isArray(body) ? body[0] : null) as Record<string, unknown> | null;
  if (!row || typeof row.total_amount !== "number") return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return { total: num(row.total_amount), gross: num(row.gross_amount), cod: num(row.charge_COD), zone: String(row.zone ?? ""), chargedWeightG: num(row.charged_weight), sentWeightG };
}

/** "≈ ₹78.5 incl. GST (COD charge ₹40) · weight 500 g · zone B" */
export function chargeText(r: ChargeEstimate): string {
  const w = r.chargedWeightG || r.sentWeightG;
  return `≈ ₹${r.total.toLocaleString("en-IN", { maximumFractionDigits: 2 })} incl. GST${r.cod ? ` (COD charge ₹${r.cod})` : ""} · weight ${w >= 1000 ? `${w / 1000} kg` : `${w} g`}${r.zone ? ` · zone ${r.zone}` : ""}`;
}
