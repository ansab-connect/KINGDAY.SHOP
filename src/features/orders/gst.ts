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
  items: Record<string, { hsn?: string; rate?: number }>;
};

export const GST_RATES = [0, 5, 12, 18, 28];

type Item = { id: string; product_name: string; variant_name: string | null; sku: string; quantity: number; line_total: number };
type Order = { subtotal: number; discount_total: number; shipping_total: number; grand_total: number; order_items: Item[] };

export type GstLine = { key: string; name: string; hsn: string; qty: number; rate: number; total: number; taxable: number; cgst: number; sgst: number; igst: number };

export function gstLines(o: Order, d: GstDetails | null, intraState: boolean): GstLine[] {
  const det = d ?? { items: {} };
  let discountLeft = o.discount_total;
  const lines: GstLine[] = o.order_items.map((i, n) => {
    const last = n === o.order_items.length - 1;
    const share = last ? discountLeft : o.subtotal ? Math.round((o.discount_total * i.line_total) / o.subtotal) : 0;
    discountLeft -= share;
    const rate = det.items[i.id]?.rate ?? 18;
    return split(i.id, `${i.product_name}${i.variant_name ? ` – ${i.variant_name}` : ""}`, det.items[i.id]?.hsn ?? "", i.quantity, rate, i.line_total - share, intraState);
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
