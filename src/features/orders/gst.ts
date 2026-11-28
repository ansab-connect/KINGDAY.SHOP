/**
 * GST tax invoice for a product order. Amounts always come from the real order (prices are
 * GST-inclusive): each line's value after its share of the discount is split into taxable
 * value + GST. Only HSN, rate and buyer GSTIN are entered by staff.
 */
export type GstDetails = {
  invoice_no?: string;
  invoice_date?: string;
  buyer_gstin?: string;
  ship_hsn?: string;
  /** "auto" = by delivery state (Kerala: CGST + SGST, else IGST). */
  tax_type?: "auto" | "intra" | "inter";
  items: Record<string, { hsn?: string; rate?: number }>;
  /** GST-bill-only line amounts (paise, incl. GST) when a discount is given on the GST bill. Never above the estimate. The KING DAY order stays as it is. */
  prices?: Record<string, number>;
  /** Why the GST bill is lower than the estimate (required when prices are set). */
  discount_reason?: string;
};

export const GST_RATES = [0, 5, 12, 18, 28];

type Item = { id: string; product_name: string; variant_name: string | null; sku: string; quantity: number; line_total: number };
type Order = { subtotal: number; discount_total: number; shipping_total: number; grand_total: number; order_items: Item[] };

export type GstLine = { key: string; name: string; hsn: string; qty: number; rate: number; total: number; taxable: number; cgst: number; sgst: number; igst: number };

/** Line amounts of the KING DAY order (estimate), after its own discount. */
export function estimateLines(o: Order, d: GstDetails | null, intraState: boolean): GstLine[] {
  return gstLines(o, d ? { ...d, prices: undefined } : null, intraState);
}

export function gstLines(o: Order, d: GstDetails | null, intraState: boolean): GstLine[] {
  const det = d ?? { items: {} };
  let discountLeft = o.discount_total;
  const lines: GstLine[] = o.order_items.map((i, n) => {
    const last = n === o.order_items.length - 1;
    const share = last ? discountLeft : o.subtotal ? Math.round((o.discount_total * i.line_total) / o.subtotal) : 0;
    discountLeft -= share;
    const rate = det.items[i.id]?.rate ?? 18;
    const est = i.line_total - share;
    const own = det.prices?.[i.id];
    const total = typeof own === "number" && own >= 0 && own < est ? own : est;
    return split(i.id, `${i.product_name}${i.variant_name ? ` – ${i.variant_name}` : ""}`, det.items[i.id]?.hsn ?? "", i.quantity, rate, total, intraState);
  });
  if (o.shipping_total > 0) {
    const rate = Math.max(0, ...lines.map((l) => l.rate));
    lines.push(split("ship", "Delivery charges", det.ship_hsn || "9968", 1, rate, o.shipping_total, intraState));
  }
  return lines;
}

function split(key: string, name: string, hsn: string, qty: number, rate: number, total: number, intra: boolean): GstLine {
  const taxable = Math.round((total * 100) / (100 + rate));
  const tax = total - taxable;
  const cgst = intra ? Math.floor(tax / 2) : 0;
  return { key, name, hsn, qty, rate, total, taxable, cgst, sgst: intra ? tax - cgst : 0, igst: intra ? 0 : tax };
}

/** Kerala sale: CGST + SGST. Other states: IGST. Staff can override per bill. */
export function isIntra(d: GstDetails | null, state: string | null | undefined): boolean {
  if (d?.tax_type === "intra") return true;
  if (d?.tax_type === "inter") return false;
  return !state || /kerala/i.test(state);
}

const STATES: [string, string][] = [
  ["01", "Jammu and Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"], ["05", "Uttarakhand"], ["06", "Haryana"],
  ["07", "Delhi"], ["08", "Rajasthan"], ["09", "Uttar Pradesh"], ["10", "Bihar"], ["11", "Sikkim"], ["12", "Arunachal Pradesh"], ["13", "Nagaland"],
  ["14", "Manipur"], ["15", "Mizoram"], ["16", "Tripura"], ["17", "Meghalaya"], ["18", "Assam"], ["19", "West Bengal"], ["20", "Jharkhand"],
  ["21", "Odisha"], ["22", "Chhattisgarh"], ["23", "Madhya Pradesh"], ["24", "Gujarat"], ["26", "Dadra and Nagar Haveli and Daman and Diu"],
  ["27", "Maharashtra"], ["29", "Karnataka"], ["30", "Goa"], ["31", "Lakshadweep"], ["32", "Kerala"], ["33", "Tamil Nadu"], ["34", "Puducherry"],
  ["35", "Andaman and Nicobar Islands"], ["36", "Telangana"], ["37", "Andhra Pradesh"], ["38", "Ladakh"],
];

/** Place of supply in the GST portal format, e.g. "32-Kerala". */
export function placeOfSupply(state: string | null | undefined): string {
  const t = (state ?? "").trim().toLowerCase();
  const hit = STATES.find(([, n]) => n.toLowerCase() === t) ?? STATES.find(([, n]) => t && (n.toLowerCase().includes(t) || t.includes(n.toLowerCase())));
  return hit ? `${hit[0]}-${hit[1]}` : "32-Kerala";
}
