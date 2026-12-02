import type { RegisterLine } from "@/features/purchases/queries";

/**
 * GST purchase reports, built from register lines (received GST invoices only).
 * Totals are summed per line; invoice totals per distinct invoice so nothing is counted twice.
 * Total input GST = CGST + SGST + IGST. ITC eligibility is never assumed: only invoices
 * marked "eligible" after review are shown as eligible.
 */
export function purchaseReport(lines: RegisterLine[]) {
  const invoices = new Map<string, { total: number; itc: string; supplier: string; month: string; gst: number }>();
  for (const l of lines) {
    const e = invoices.get(l.bill_id) ?? { total: l.invoice_total, itc: l.itc_status, supplier: l.supplier, month: l.date.slice(0, 7), gst: 0 };
    e.gst += l.gst;
    invoices.set(l.bill_id, e);
  }
  const sum = (k: "taxable" | "cgst" | "sgst" | "igst" | "gst" | "qty") => lines.reduce((s, l) => s + l[k], 0);
  const totals = {
    invoices: invoices.size,
    invoiceValue: [...invoices.values()].reduce((s, i) => s + i.total, 0),
    taxable: sum("taxable"),
    cgst: sum("cgst"),
    sgst: sum("sgst"),
    igst: sum("igst"),
    inputGst: sum("cgst") + sum("sgst") + sum("igst"),
    itcEligible: [...invoices.values()].filter((i) => i.itc === "eligible").reduce((s, i) => s + i.gst, 0),
    itcUnreviewed: [...invoices.values()].filter((i) => i.itc === "unreviewed").reduce((s, i) => s + i.gst, 0),
  };

  const group = <K extends string>(key: (l: RegisterLine) => K) => {
    const m = new Map<K, { key: K; invoices: Set<string>; qty: number; taxable: number; cgst: number; sgst: number; igst: number; gst: number; total: number }>();
    for (const l of lines) {
      const k = key(l);
      const e = m.get(k) ?? { key: k, invoices: new Set<string>(), qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, gst: 0, total: 0 };
      e.invoices.add(l.bill_id);
      e.qty += l.qty;
      e.taxable += l.taxable;
      e.cgst += l.cgst;
      e.sgst += l.sgst;
      e.igst += l.igst;
      e.gst += l.gst;
      e.total += l.total;
      m.set(k, e);
    }
    return [...m.values()].map((e) => ({ ...e, invoiceCount: e.invoices.size }));
  };

  const bySupplier = group((l) => l.supplier).sort((a, b) => b.total - a.total);
  const byMonth = group((l) => l.date.slice(0, 7)).sort((a, b) => b.key.localeCompare(a.key));

  // Product-wise with purchase history: latest and previous rate by invoice date.
  const byProduct = group((l) => l.variant_id ?? `text:${l.product.toLowerCase()}`).map((g) => {
    const ls = lines.filter((l) => (l.variant_id ?? `text:${l.product.toLowerCase()}`) === g.key).sort((a, b) => b.date.localeCompare(a.date) || b.bill_number.localeCompare(a.bill_number));
    return {
      ...g,
      product: ls[0].product,
      sku: ls[0].sku,
      variant_id: ls[0].variant_id,
      product_id: ls[0].product_id,
      latestRate: ls[0].rate,
      latestDate: ls[0].date,
      previousRate: ls[1]?.rate ?? null,
      previousQty: ls.slice(1).reduce((s, l) => s + l.qty, 0),
      suppliers: [...new Set(ls.map((l) => l.supplier))],
    };
  });
  byProduct.sort((a, b) => b.total - a.total);
  return { totals, bySupplier, byMonth, byProduct };
}
