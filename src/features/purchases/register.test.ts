import { describe, expect, it } from "vitest";
import { purchaseReport } from "./register";
import type { RegisterLine } from "./queries";

const line = (p: Partial<RegisterLine>): RegisterLine => ({
  bill_id: "b1", bill_number: "PB1", invoice_no: "I1", supplier: "Hero", supplier_gstin: null, date: "2026-11-05", tax_type: "intra", itc_status: "unreviewed",
  product: "Jeep", product_id: "p1", variant_id: "v1", sku: "J1", hsn: null, qty: 1, rate: 1000, discount: 0, taxable: 1000, gst_rate: 18,
  cgst: 90, sgst: 90, igst: 0, gst: 180, total: 1180, invoice_total: 2360, ...p,
});

describe("purchaseReport", () => {
  const lines = [
    line({}),
    line({ product: "Cycle", variant_id: "v2", sku: "C1" }),
    line({ bill_id: "b2", bill_number: "PB2", date: "2026-12-01", supplier: "Ace", tax_type: "inter", cgst: 0, sgst: 0, igst: 360, gst: 360, taxable: 2000, qty: 2, rate: 1200, total: 2360, invoice_total: 2360, itc_status: "eligible" }),
  ];
  const r = purchaseReport(lines);
  it("input GST = CGST + SGST + IGST; invoice totals counted once per invoice", () => {
    expect(r.totals.inputGst).toBe(180 + 180 + 360);
    expect(r.totals.invoices).toBe(2);
    expect(r.totals.invoiceValue).toBe(2360 + 2360);
  });
  it("ITC: only reviewed-eligible invoices count as eligible", () => {
    expect(r.totals.itcEligible).toBe(360);
    expect(r.totals.itcUnreviewed).toBe(360);
  });
  it("product history: latest and previous rate, previous quantity", () => {
    const jeep = r.byProduct.find((p) => p.variant_id === "v1")!;
    expect([jeep.qty, jeep.latestRate, jeep.previousRate, jeep.previousQty]).toEqual([3, 1200, 1000, 1]);
    expect(r.byMonth.map((m) => m.key)).toEqual(["2026-12", "2026-11"]);
  });
});
