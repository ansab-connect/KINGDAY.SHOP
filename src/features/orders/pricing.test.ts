import { describe, expect, it } from "vitest";
import { estimateTotals } from "./pricing";

const s = { flatShipping: 9900, freeShippingAbove: null, freeShippingPrepaid: true };

describe("estimateTotals", () => {
  it("prepaid: % off and free delivery", () => {
    expect(estimateTotals(1999900, 2, 3, true, s)).toEqual({ subtotal: 3999800, discount: 119994, shipping: 0, codFee: 0, total: 3879806 });
  });
  it("COD: its own % and normal delivery", () => {
    expect(estimateTotals(1999900, 1, 0, false, s)).toEqual({ subtotal: 1999900, discount: 0, shipping: 9900, codFee: 0, total: 2009800 });
  });
  it("free-delivery threshold still applies to COD", () => {
    expect(estimateTotals(500000, 1, 0, false, { ...s, freeShippingAbove: 400000 }).shipping).toBe(0);
  });
  it("COD charge: added to COD only, even when delivery is free", () => {
    const f = { ...s, codFee: 4900 };
    expect(estimateTotals(500000, 1, 0, false, { ...f, flatShipping: 0 })).toEqual({ subtotal: 500000, discount: 0, shipping: 4900, codFee: 4900, total: 504900 });
    expect(estimateTotals(500000, 1, 0, true, f)).toEqual({ subtotal: 500000, discount: 0, shipping: 0, codFee: 0, total: 500000 });
  });
});
