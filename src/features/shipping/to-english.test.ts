import { describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ cacheLife: () => {} }));
import { needsEnglish } from "./to-english";

describe("needsEnglish", () => {
  it("spots Malayalam, ignores English", () => {
    expect(needsEnglish("മങ്ങാട്ടുകോണം")).toBe(true);
    expect(needsEnglish("House 12, MG Road – Kochi")).toBe(false);
  });
});
