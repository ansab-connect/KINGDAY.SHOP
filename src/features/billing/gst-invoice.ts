/**
 * GST Tax Invoice (MOTHERBITS TECHNOLOGIES LLP) maths. Amounts in paise.
 * GST is charged on product lines only; delivery / handling / assembly charges are
 * listed separately with no GST. Shared by the admin editor (live preview) and the
 * server action (which recomputes everything before saving).
 */

export const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28] as const;

export type GstLineInput = {
  name: string;
  hsn: string;
  qty: number;
  /** Price per unit (paise): GST-inclusive when the invoice says prices include GST, else the taxable price. */
  unit_price: number;
  /** Discount on the whole line (paise, same basis as the price). */
  discount: number;
  rate: number;
};
export type GstLine = GstLineInput & { gross: number; taxable: number; cgst: number; sgst: number; igst: number; total: number };
export type GstCharge = { label: string; amount: number };
export type GstTotals = { taxable_total: number; cgst_total: number; sgst_total: number; igst_total: number; charges_total: number; grand_total: number };

export function computeLine(l: GstLineInput, intra: boolean, pricesIncludeGst: boolean): GstLine {
  const gross = Math.round(l.qty * l.unit_price);
  const net = Math.max(0, gross - Math.round(l.discount));
  const taxable = pricesIncludeGst ? Math.round((net * 100) / (100 + l.rate)) : net;
  const tax = pricesIncludeGst ? net - taxable : Math.round((taxable * l.rate) / 100);
  const cgst = intra ? Math.floor(tax / 2) : 0;
  return { ...l, gross, taxable, cgst, sgst: intra ? tax - cgst : 0, igst: intra ? 0 : tax, total: taxable + tax };
}

export function computeInvoice(lines: GstLineInput[], charges: GstCharge[], intra: boolean, pricesIncludeGst: boolean): { lines: GstLine[]; charges: GstCharge[]; totals: GstTotals } {
  const out = lines.map((l) => computeLine(l, intra, pricesIncludeGst));
  const sum = (k: "taxable" | "cgst" | "sgst" | "igst" | "total") => out.reduce((n, l) => n + l[k], 0);
  const charges_total = charges.reduce((n, c) => n + Math.round(c.amount), 0);
  return {
    lines: out,
    charges,
    totals: { taxable_total: sum("taxable"), cgst_total: sum("cgst"), sgst_total: sum("sgst"), igst_total: sum("igst"), charges_total, grand_total: sum("total") + charges_total },
  };
}

/** Kerala seller: buyer in Kerala → CGST + SGST, other state → IGST. */
export const isIntraState = (sellerState: string | null | undefined, supplyState: string | null | undefined) =>
  !supplyState || (sellerState ?? "Kerala").trim().toLowerCase() === supplyState.trim().toLowerCase() || (/kerala/i.test(sellerState ?? "Kerala") && /kerala/i.test(supplyState));

export const GSTIN_RE = /^[0-9]{2}[A-Z0-9]{13}$/;

/** Indian-style amount in words (rupees and paise). */
export function amountInWords(paise: number) {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (n: number) => (n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ""}`);
  const three = (n: number) => (n >= 100 ? `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${two(n % 100)}` : ""}` : two(n));
  const words = (n: number): string => {
    if (n === 0) return "Zero";
    const parts: string[] = [];
    const crore = Math.floor(n / 1e7), lakh = Math.floor((n % 1e7) / 1e5), thousand = Math.floor((n % 1e5) / 1e3), rest = n % 1e3;
    if (crore) parts.push(`${words(crore)} Crore`);
    if (lakh) parts.push(`${two(lakh)} Lakh`);
    if (thousand) parts.push(`${two(thousand)} Thousand`);
    if (rest) parts.push(three(rest));
    return parts.join(" ");
  };
  const r = Math.floor(Math.abs(paise) / 100), p = Math.abs(paise) % 100;
  return `Rupees ${words(r)}${p ? ` and ${two(p)} Paise` : ""} Only`;
}

/** Ship-to on a GST invoice (the order's delivery address, editable). */
export type ShipTo = { full_name: string; phone: string; line1: string; line2: string; landmark: string; city: string; state: string; postal_code: string };
export const EMPTY_SHIP: ShipTo = { full_name: "", phone: "", line1: "", line2: "", landmark: "", city: "", state: "", postal_code: "" };
/** Stored ship_to (order delivery address) → editor fields. */
export const toShipTo = (s: Record<string, string | null | undefined> | null | undefined): ShipTo =>
  Object.fromEntries(Object.keys(EMPTY_SHIP).map((k) => [k, String(s?.[k] ?? "")])) as ShipTo;
