import { describe, expect, it } from "vitest";
import { codAllowed, codPriceOk } from "./cod-rule";

describe("COD price rule", () => {
  const rule = { codEnabled: true, codMinPrice: 50000, codMaxPrice: 500000 };
  it("allows prices inside the range only", () => {
    expect(codPriceOk(49999, rule)).toBe(false);
    expect(codPriceOk(50000, rule)).toBe(true);
    expect(codPriceOk(500000, rule)).toBe(true);
    expect(codPriceOk(500001, rule)).toBe(false);
  });
  it("blank limits mean no limit", () => {
    expect(codPriceOk(99_999_999, { codMinPrice: null, codMaxPrice: null })).toBe(true);
  });
  it("a category can switch COD off but never on", () => {
    expect(codAllowed(100000, rule, true)).toBe(false);
    expect(codAllowed(900000, rule, false)).toBe(false);
    expect(codAllowed(100000, { ...rule, codEnabled: false }, false)).toBe(false);
    expect(codAllowed(100000, rule, false)).toBe(true);
  });
});
