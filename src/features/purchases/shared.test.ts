import { describe, expect, it } from "vitest";
import { computePurchase, matchVariant, normaliseGst, type VariantOption } from "./shared";

const opts: VariantOption[] = [
  { id: "a", product: "Hero Sprint MTB", label: "Hero Sprint MTB · 26 Inch · Single Speed", sku: "KD-HSP-26S" },
  { id: "b", product: "Hero Sprint MTB", label: "Hero Sprint MTB · 26 Inch · Multi Speed", sku: "KD-HSP-26M" },
  { id: "c", product: "Thunder 12V Ride-on Jeep", label: "Thunder 12V Ride-on Jeep · Red", sku: "KD-THU-RED" },
];

describe("purchase line matching", () => {
  it("uses an SKU printed on the line", () => {
    expect(matchVariant("KD-HSP-26M Hero sprint", opts)?.id).toBe("b");
  });
  it("matches by product and variant words", () => {
    expect(matchVariant("HERO SPRINT MTB 26\" MULTI SPEED", opts)?.id).toBe("b");
    expect(matchVariant("Thunder jeep 12v red", opts)?.id).toBe("c");
  });
  it("returns nothing when unsure", () => {
    expect(matchVariant("Packing material", opts)).toBeNull();
  });
  it("normalises GST rates", () => {
    expect(normaliseGst(12)).toBe(12);
    expect(normaliseGst(0.18)).toBe(18);
    expect(normaliseGst(17.9)).toBe(18);
  });
});

describe("computePurchase (mirrors save_purchase_invoice)", () => {
  it("GST intra: discount before GST, CGST/SGST split", () => {
    const r = computePurchase([{ quantity: 3, unit_cost_paise: 100000, discount_paise: 10000, gst_rate: 18 }], "gst", "intra");
    expect([r.taxable, r.cgst, r.sgst, r.igst, r.total]).toEqual([290000, 26100, 26100, 0, 342200]);
  });
  it("GST inter: all IGST; odd GST splits down/up", () => {
    expect(computePurchase([{ quantity: 1, unit_cost_paise: 101, discount_paise: 0, gst_rate: 5 }], "gst", "intra")).toMatchObject({ cgst: 2, sgst: 3 });
    expect(computePurchase([{ quantity: 5, unit_cost_paise: 100000, discount_paise: 0, gst_rate: 18 }], "gst", "inter")).toMatchObject({ igst: 90000, cgst: 0 });
  });
  it("estimation: never any GST", () => {
    expect(computePurchase([{ quantity: 2, unit_cost_paise: 50000, discount_paise: 0, gst_rate: 18 }], "estimate", "intra")).toMatchObject({ gst: 0, total: 100000 });
  });
});
