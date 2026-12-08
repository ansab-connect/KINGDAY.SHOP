import { describe, expect, it } from "vitest";
import { parsePolicies, policyBlocks } from "@/features/marketing/policies-config";

describe("policies", () => {
  it("turns plain text into headings, paragraphs and bullets", () => {
    expect(policyBlocks("## Charges\nWe deliver\nacross Kerala.\n- Free above 4000\n- Rs 99 below\n\nCall us.")).toEqual([
      { kind: "h", text: "Charges" },
      { kind: "p", text: "We deliver across Kerala." },
      { kind: "ul", items: ["Free above 4000", "Rs 99 below"] },
      { kind: "p", text: "Call us." },
    ]);
    expect(policyBlocks("   \n\n ")).toEqual([]);
  });
  it("reads the stored setting defensively", () => {
    const p = parsePolicies({ shipping: { body: "Hi", updatedAt: "2026-12-08T10:00:00Z" }, returns: { body: 5 }, evil: { body: "x" } });
    expect(p.shipping).toEqual({ body: "Hi", updatedAt: "2026-12-08T10:00:00Z" });
    expect(p.returns.body).toBe("");
    expect(Object.keys(p)).not.toContain("evil");
    expect(parsePolicies(null).terms.body).toBe("");
  });
});
