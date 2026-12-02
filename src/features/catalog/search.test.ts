import { describe, expect, it } from "vitest";
import { editDistance, normalize, rank, suggestQuery, tokens, wordMatch } from "@/features/catalog/search";

const doc = (name: string, extra = "") => ({ name, fields: [{ text: name, weight: 10 }, { text: extra, weight: 2 }] });
const items = [
  doc("Hero Sprint 24 inch Bicycle", "gear cycle mtb"),
  doc("Kids Electric Jeep 4x4", "battery ride-on car"),
  doc("Fold Scooter Pink", "kick scooter girls"),
  doc("Baby Tricycle Smart", "trike toddler"),
  doc("Hero 20\" Kids Cycle", "single speed"),
];
const names = (q: string) => rank(items, q, (d) => d).items.map((d) => d.name);

describe("store search", () => {
  it("normalises inch sizes", () => {
    expect(normalize('24" Cycle')).toBe("24 inch cycle");
    expect(normalize("24-inch")).toBe("24 inch");
    expect(normalize("26inch MTB")).toBe("26 inch mtb");
    expect(tokens("Best cycle for kids")).toEqual(["cycle", "kids"]);
  });
  it("edit distance with swaps", () => {
    expect(editDistance("bicycle", "bicylce")).toBe(1);
    expect(editDistance("scooter", "scoter")).toBe(1);
    expect(editDistance("jeep", "truck", 2)).toBe(3);
  });
  it("matches partial words and typos", () => {
    expect(wordMatch("bicy", "bicycle")).toBeGreaterThan(0);
    expect(wordMatch("scoter", "scooter")).toBeGreaterThan(0);
    expect(wordMatch("2", "24")).toBe(0);
    expect(wordMatch("24", "2")).toBe(0);
  });
  it("finds 24 inch bicycles first", () => {
    expect(names("24 inch bicycle")[0]).toBe("Hero Sprint 24 inch Bicycle");
    expect(names('24" cycle')[0]).toBe("Hero Sprint 24 inch Bicycle");
  });
  it("is typo tolerant and uses related words", () => {
    expect(names("scoter")).toEqual(["Fold Scooter Pink"]);
    expect(names("scooty")).toEqual(["Fold Scooter Pink"]);
    expect(names("trike")).toContain("Baby Tricycle Smart");
    expect(names("jeeep")).toEqual(["Kids Electric Jeep 4x4"]);
    expect(names("cycle")).toEqual(expect.arrayContaining(["Hero Sprint 24 inch Bicycle", "Hero 20\" Kids Cycle"]));
  });
  it("returns related results when nothing matches every word", () => {
    const r = rank(items, "pink unicorn scooter", (d) => d);
    expect(r.related).toBe(true);
    expect(r.items[0].name).toBe("Fold Scooter Pink");
    expect(rank(items, "zzzzqqq", (d) => d).items).toEqual([]);
  });
  it("suggests a corrected query", () => {
    expect(suggestQuery("bicylce", ["bicycle", "scooter"])).toBe("bicycle");
    expect(suggestQuery("bicycle", ["bicycle"])).toBeNull();
  });
});

describe("short typos", () => {
  it("forgives one slip in a three-letter word", () => {
    expect(wordMatch("jep", "jeep")).toBeGreaterThan(0);
    expect(wordMatch("cra", "car")).toBeGreaterThan(0);
    expect(wordMatch("jep", "bicycle")).toBe(0);
    expect(names("jep")[0]).toBe("Kids Electric Jeep 4x4");
  });
});
