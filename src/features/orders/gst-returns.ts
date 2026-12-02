import "server-only";
import { gstLines, isIntra, placeOfSupply, type GstDetails } from "@/features/orders/gst";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Monthly GST data for the GST Returns page and the GSTR-1 / GSTR-3B downloads: orders placed
 * with GST invoice ON (dated by the order), plus GST tax bills made on other orders (dated by
 * the bill). Cancelled orders are left out. GST is on product amounts only.
 */
export type GstBill = {
  /** New GST tax invoice id (0056); legacy bills have none and print from the order. */
  docId?: string;
  orderId: string;
  orderNumber: string;
  invoiceNo: string;
  invoiceDate: string;
  buyer: string;
  buyerGstin: string | null;
  pos: string;
  intra: boolean;
  value: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  lines: { hsn: string; name: string; qty: number; rate: number; total: number; taxable: number; cgst: number; sgst: number; igst: number }[];
};

type Row = {
  id: string; order_number: string; status: string; customer_name: string; shipping_address: { state?: string | null } | null;
  subtotal: number; discount_total: number; shipping_total: number; grand_total: number; gst_details: GstDetails | null; gst_invoice: boolean | null; placed_at: string;
  order_items: { id: string; product_name: string; variant_name: string | null; sku: string; quantity: number; line_total: number; gst_rate: number | null; hsn_code: string | null }[];
};

export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  const end = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return { from: `${month}-01`, to: end };
}

export async function getGstBills(month: string): Promise<GstBill[]> {
  const { from, to } = monthRange(month);
  const cols = "id, order_number, status, customer_name, shipping_address, subtotal, discount_total, shipping_total, grand_total, gst_details, gst_invoice, placed_at, order_items(id, product_name, variant_name, sku, quantity, line_total, gst_rate, hsn_code)";
  const db = createAdminClient();
  // New GST tax invoices (0056): only ISSUED ones count; drafts and cancelled ones never do.
  const [issuedRes, allRes, cutRes] = await Promise.all([
    db.from("gst_invoices").select("id, order_id, invoice_number, invoice_date, tax_type, place_of_supply, buyer, lines, grand_total, orders(order_number)").eq("status", "issued").gte("invoice_date", from).lt("invoice_date", to).limit(5000),
    db.from("gst_invoices").select("order_id").limit(20000),
    db.from("store_settings").select("value").eq("key", "tax.gst_invoice_cutover").maybeSingle(),
  ]);
  const newTable = !issuedRes.error;
  const covered = new Set(((allRes.data ?? []) as { order_id: string }[]).map((r) => r.order_id));
  const cutover = typeof (cutRes.data as { value?: unknown } | null)?.value === "string" ? String((cutRes.data as { value: string }).value) : null;
  type NewRow = { id: string; order_id: string; invoice_number: string; invoice_date: string; tax_type: string; place_of_supply: string | null; buyer: { name?: string; gstin?: string } | null; grand_total: number; orders: { order_number: string } | null; lines: { name: string; hsn: string; qty: number; rate: number; total: number; taxable: number; cgst: number; sgst: number; igst: number }[] };
  const issued: GstBill[] = ((issuedRes.data ?? []) as unknown as NewRow[]).map((i) => {
    const sum = (k: "taxable" | "cgst" | "sgst" | "igst") => i.lines.reduce((n, l) => n + Number(l[k] ?? 0), 0);
    return {
      docId: i.id,
      orderId: i.order_id,
      orderNumber: i.orders?.order_number ?? "",
      invoiceNo: i.invoice_number,
      invoiceDate: i.invoice_date,
      buyer: i.buyer?.name ?? "",
      buyerGstin: i.buyer?.gstin || null,
      pos: i.place_of_supply || "32-Kerala",
      intra: i.tax_type === "intra",
      value: i.grand_total,
      taxable: sum("taxable"),
      cgst: sum("cgst"),
      sgst: sum("sgst"),
      igst: sum("igst"),
      lines: i.lines.map((l) => ({ hsn: l.hsn, name: l.name, qty: Number(l.qty), rate: Number(l.rate), total: Number(l.total), taxable: Number(l.taxable), cgst: Number(l.cgst), sgst: Number(l.sgst), igst: Number(l.igst) })),
    };
  });

  // Earlier GST bills (before MBT KD numbering) keep counting exactly as before, unless the order
  // now has a new GST invoice. GST-mode orders count automatically only if placed before the change.
  let placedQuery = db.from("orders").select(cols).eq("gst_invoice", true).neq("status", "cancelled").is("gst_details->>invoice_date", null).gte("placed_at", `${from}T00:00:00+05:30`).lt("placed_at", `${to}T00:00:00+05:30`).limit(5000);
  if (newTable && cutover) placedQuery = placedQuery.lt("placed_at", cutover);
  const [{ data: billed }, { data: placed }] = await Promise.all([
    db.from("orders").select(cols).not("gst_details", "is", null).neq("status", "cancelled").gte("gst_details->>invoice_date", from).lt("gst_details->>invoice_date", to).limit(5000),
    placedQuery,
  ]);
  const seen = new Set<string>();
  const rows = [...((billed ?? []) as unknown as Row[]), ...((placed ?? []) as unknown as Row[])].filter((o) => !covered.has(o.id) && !seen.has(o.id) && seen.add(o.id));
  const legacy = rows.map((o) => {
      const d: GstDetails = o.gst_details ?? { items: {} };
      const istDate = new Date(new Date(o.placed_at).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
      const state = o.shipping_address?.state ?? null;
      const intra = isIntra(d, state);
      const lines = gstLines(o, d, intra);
      const sum = (k: "taxable" | "cgst" | "sgst" | "igst") => lines.reduce((n, l) => n + l[k], 0);
      return {
        orderId: o.id,
        orderNumber: o.order_number,
        invoiceNo: d.invoice_no || o.order_number,
        invoiceDate: d.invoice_date ?? istDate,
        buyer: o.customer_name,
        buyerGstin: d.buyer_gstin ?? null,
        pos: placeOfSupply(state),
        intra,
        value: o.grand_total,
        taxable: sum("taxable"),
        cgst: sum("cgst"),
        sgst: sum("sgst"),
        igst: sum("igst"),
        lines: lines.map((l) => ({ hsn: l.hsn, name: l.name, qty: l.qty, rate: l.rate, total: l.total, taxable: l.taxable, cgst: l.cgst, sgst: l.sgst, igst: l.igst })),
      };
    });
  return [...issued, ...legacy].sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate) || a.invoiceNo.localeCompare(b.invoiceNo));
}

const r2 = (paise: number) => (paise / 100).toFixed(2);
const portalDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${String(d.getUTCDate()).padStart(2, "0")}-${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })}-${d.getUTCFullYear()}`;
};
const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csv = (head: string[], rows: unknown[][]) => [head.join(","), ...rows.map((r) => r.map(cell).join(","))].join("\n");

/** Group a bill's lines by GST rate (GSTR-1 wants one row per invoice per rate). */
function byRate(b: GstBill) {
  const m = new Map<number, { taxable: number; tax: number }>();
  for (const l of b.lines) {
    const x = m.get(l.rate) ?? { taxable: 0, tax: 0 };
    x.taxable += l.taxable;
    x.tax += l.cgst + l.sgst + l.igst;
    m.set(l.rate, x);
  }
  return [...m.entries()];
}

/** CSV files in the GST offline-tool column layout. */
export function gstCsv(kind: string, bills: GstBill[]): string | null {
  const b2b = bills.filter((b) => b.buyerGstin);
  const b2c = bills.filter((b) => !b.buyerGstin);
  // B2C Large: inter-state, invoice value above ₹1,00,000, unregistered buyer.
  const b2cl = b2c.filter((b) => !b.intra && b.value > 10_000_000);
  const b2cs = b2c.filter((b) => !b2cl.includes(b));

  if (kind === "b2b") {
    return csv(
      ["GSTIN/UIN of Recipient", "Receiver Name", "Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Reverse Charge", "Applicable % of Tax Rate", "Invoice Type", "E-Commerce GSTIN", "Rate", "Taxable Value", "Cess Amount"],
      b2b.flatMap((b) => byRate(b).map(([rate, x]) => [b.buyerGstin, b.buyer, b.invoiceNo, portalDate(b.invoiceDate), r2(b.value), b.pos, "N", "", "Regular B2B", "", rate, r2(x.taxable), "0.00"])),
    );
  }
  if (kind === "b2cl") {
    return csv(
      ["Invoice Number", "Invoice date", "Invoice Value", "Place Of Supply", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount", "E-Commerce GSTIN"],
      b2cl.flatMap((b) => byRate(b).map(([rate, x]) => [b.invoiceNo, portalDate(b.invoiceDate), r2(b.value), b.pos, "", rate, r2(x.taxable), "0.00", ""])),
    );
  }
  if (kind === "b2cs") {
    const m = new Map<string, { pos: string; rate: number; taxable: number }>();
    for (const b of b2cs) for (const [rate, x] of byRate(b)) {
      const k = `${b.pos}|${rate}`;
      const y = m.get(k) ?? { pos: b.pos, rate, taxable: 0 };
      y.taxable += x.taxable;
      m.set(k, y);
    }
    return csv(["Type", "Place Of Supply", "Applicable % of Tax Rate", "Rate", "Taxable Value", "Cess Amount", "E-Commerce GSTIN"], [...m.values()].map((y) => ["OE", y.pos, "", y.rate, r2(y.taxable), "0.00", ""]));
  }
  if (kind === "hsn") {
    const m = new Map<string, { hsn: string; name: string; rate: number; qty: number; total: number; taxable: number; igst: number; cgst: number; sgst: number }>();
    for (const b of bills) for (const l of b.lines) {
      const k = `${l.hsn}|${l.rate}`;
      const y = m.get(k) ?? { hsn: l.hsn, name: l.name, rate: l.rate, qty: 0, total: 0, taxable: 0, igst: 0, cgst: 0, sgst: 0 };
      y.qty += l.qty; y.total += l.total; y.taxable += l.taxable; y.igst += l.igst; y.cgst += l.cgst; y.sgst += l.sgst;
      m.set(k, y);
    }
    return csv(
      ["HSN", "Description", "UQC", "Total Quantity", "Total Value", "Rate", "Taxable Value", "Integrated Tax Amount", "Central Tax Amount", "State/UT Tax Amount", "Cess Amount"],
      [...m.values()].map((y) => [y.hsn || "MISSING", y.name, "NOS-NUMBERS", y.qty, r2(y.total), y.rate, r2(y.taxable), r2(y.igst), r2(y.cgst), r2(y.sgst), "0.00"]),
    );
  }
  if (kind === "docs") {
    const nums = bills.map((b) => b.invoiceNo).sort();
    return csv(["Nature of Document", "Sr. No. From", "Sr. No. To", "Total Number", "Cancelled"], nums.length ? [["Invoices for outward supply", nums[0], nums.at(-1), nums.length, 0]] : []);
  }
  if (kind === "3b") {
    const t = (k: "taxable" | "cgst" | "sgst" | "igst", list = bills) => list.reduce((n, b) => n + b[k], 0);
    const inter = new Map<string, { taxable: number; igst: number }>();
    for (const b of b2c.filter((x) => !x.intra)) {
      const y = inter.get(b.pos) ?? { taxable: 0, igst: 0 };
      y.taxable += b.taxable; y.igst += b.igst;
      inter.set(b.pos, y);
    }
    return csv(["Section", "Description", "Place of supply", "Taxable value", "Integrated tax", "Central tax", "State/UT tax", "Cess"], [
      ["3.1(a)", "Outward taxable supplies (other than zero rated, nil rated and exempted)", "", r2(t("taxable")), r2(t("igst")), r2(t("cgst")), r2(t("sgst")), "0.00"],
      ...[...inter.entries()].map(([pos, y]) => ["3.2", "Inter-state supplies to unregistered persons", pos, r2(y.taxable), r2(y.igst), "", "", ""]),
      ["4", "Eligible ITC: take from your GSTR-2B on the GST portal (purchases)", "", "", "", "", "", ""],
    ]);
  }
  if (kind === "register") {
    return csv(
      ["Invoice no", "Invoice date", "Order", "Buyer", "Buyer GSTIN", "Place of supply", "Invoice value", "Taxable value", "CGST", "SGST", "IGST"],
      bills.map((b) => [b.invoiceNo, b.invoiceDate, b.orderNumber, b.buyer, b.buyerGstin ?? "", b.pos, r2(b.value), r2(b.taxable), r2(b.cgst), r2(b.sgst), r2(b.igst)]),
    );
  }
  return null;
}
