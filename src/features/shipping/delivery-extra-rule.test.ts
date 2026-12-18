import { describe, expect, it } from "vitest";
import { extraAbove, STORE_PAID_DELIVERY } from "./delivery-extra-rule";

describe("extra delivery above ₹200", () => {
  it("charges only the part above ₹200, in whole rupees", () => {
    expect(extraAbove(42050, STORE_PAID_DELIVERY)).toBe(22100);
    expect(extraAbove(20000, STORE_PAID_DELIVERY)).toBe(0);
    expect(extraAbove(8994, STORE_PAID_DELIVERY)).toBe(0);
  });
});
