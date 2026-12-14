import { describe, expect, it } from "vitest";
import { adminNav, navFor } from "@/config/admin-nav";

describe("admin nav", () => {
  it("AI Management is hidden from the menu", () => {
    const nav = navFor({ whatsapp: ["view", "create", "edit", "approve", "export"] });
    expect(nav.map((g) => g.label)).not.toContain("AI Management");
  });
  it("merges related sections", () => {
    const labels = adminNav.map((g) => g.label);
    expect(labels).toContain("Accounts & GST");
    expect(labels).not.toContain("GST");
    expect(new Set(labels).size).toBe(labels.length);
  });
});
