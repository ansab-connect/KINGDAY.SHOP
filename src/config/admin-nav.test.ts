import { describe, expect, it } from "vitest";
import { adminNav, navFor } from "@/config/admin-nav";

describe("admin nav", () => {
  it("WhatsApp manager sees only AI Management (lands on its first page)", () => {
    const nav = navFor({ whatsapp: ["view", "create", "edit", "approve", "export"] });
    expect(nav.map((g) => g.label)).toEqual(["AI Management"]);
    expect(nav[0].items[0].href).toBe("/admin/ai-management");
  });
  it("merges related sections", () => {
    const labels = adminNav.map((g) => g.label);
    expect(labels).toContain("Accounts & GST");
    expect(labels).not.toContain("GST");
    expect(new Set(labels).size).toBe(labels.length);
  });
});
