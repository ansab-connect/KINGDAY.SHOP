import { describe, expect, it } from "vitest";
import { amountInWords, computeInvoice, computeLine, isIntraState } from "@/features/billing/gst-invoice";

const line = (over: Partial<Parameters<typeof computeLine>[0]> = {}) => ({ name: "Jeep", hsn: "9503", qty: 1, unit_price: 11800_00, discount: 0, rate: 18, ...over });

describe("GST tax invoice maths", () => {
  it("splits a GST-inclusive price into taxable + CGST/SGST within Kerala", () => {
    const l = computeLine(line(), true, true);
    expect(l.taxable).toBe(10000_00);
    expect(l.cgst + l.sgst).toBe(1800_00);
    expect(l.igst).toBe(0);
    expect(l.total).toBe(11800_00);
  });
  it("uses IGST for another state", () => {
    const l = computeLine(line(), false, true);
    expect(l.igst).toBe(1800_00);
    expect(l.cgst + l.sgst).toBe(0);
  });
  it("adds GST on top when prices exclude GST, after the discount", () => {
    const l = computeLine(line({ unit_price: 5000_00, qty: 2, discount: 1000_00 }), true, false);
    expect(l.taxable).toBe(9000_00);
    expect(l.cgst + l.sgst).toBe(1620_00);
    expect(l.total).toBe(10620_00);
  });
  it("never charges GST on delivery / handling charges", () => {
    const r = computeInvoice([line()], [{ label: "Delivery", amount: 500_00 }, { label: "Assembly", amount: 300_00 }], true, true);
    expect(r.totals.charges_total).toBe(800_00);
    expect(r.totals.cgst_total + r.totals.sgst_total).toBe(1800_00);
    expect(r.totals.grand_total).toBe(11800_00 + 800_00);
  });
  it("decides intra/inter state from the seller and place of supply", () => {
    expect(isIntraState("Kerala", "Kerala")).toBe(true);
    expect(isIntraState("Kerala", "Karnataka")).toBe(false);
    expect(isIntraState("Kerala", null)).toBe(true);
  });
  it("writes amounts in words", () => {
    expect(amountInWords(1234567_50)).toBe("Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Fifty Paise Only");
  });
});
