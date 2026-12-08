import { describe, expect, it } from "vitest";
import { buildCaption, fillPlaceholders, parseCardConfig, pickFeatures, placeholderParams } from "@/features/wa/product-card";
import { budgetFrom, findCandidates, hintFromText, isExactMatch, mainCategoryOf } from "@/features/wa/product-match";
import { buildLeadReport } from "@/features/wa/report";
import { detectLanguage, isOptIn, isOptOut, isRepeat, smallTalk, wantsHuman } from "@/features/wa/rules";
import { mergeSignals, nextLead, scoreLead, shouldReport, stageFor } from "@/features/wa/scoring";
import { parseAiSettings } from "@/features/wa/settings";
import type { StoreProduct } from "@/features/catalog/types";

const product = (o: Partial<StoreProduct> & { name: string; cat: string }): StoreProduct =>
  ({
    id: o.name,
    slug: o.name.toLowerCase().replace(/\s+/g, "-"),
    name: o.name,
    sku: "SKU-1",
    category: { slug: o.cat.toLowerCase(), name: o.cat, parentSlug: null },
    brand: null,
    mrp: o.mrp ?? 2000000,
    price: o.price ?? 1500000,
    stock: o.stock ?? 5,
    variants: [],
    defaultVariantId: "v",
    option1Name: null,
    option2Name: null,
    variantTypes: [],
    prepaidDiscountPct: 0,
    codDiscountPct: 0,
    sharedImages: [],
    rating: 0,
    reviewCount: 0,
    ageRange: o.ageRange ?? "3-8 years",
    shortDescription: "",
    description: [],
    highlights: o.highlights ?? ["12V battery", "Parental remote", "Music & lights", "Soft start", "Seat belt"],
    specs: o.specs ?? [{ label: "Battery", value: "12V 7Ah" }, { label: "Weight capacity", value: "30 kg" }],
    images: [{ src: "https://x/img.jpg", alt: "" }],
    video: null,
    seoTitle: null,
    seoDescription: null,
    isNew: false,
    isBestseller: false,
    isFeatured: false,
    addedRank: 0,
  }) as StoreProduct;

describe("language", () => {
  it("detects Malayalam script, Manglish and English", () => {
    expect(detectLanguage("ഇതിന്റെ വില എത്ര?")).toBe("ml");
    expect(detectLanguage("ithinte vila ethra aanu")).toBe("manglish");
    expect(detectLanguage("delivery undo?")).toBe("manglish");
    expect(detectLanguage("What is the price of the red jeep?")).toBe("en");
  });
});

describe("rules", () => {
  it("opt-out / opt-in / human / small talk / repeats", () => {
    expect(isOptOut("STOP")).toBe(true);
    expect(isOptOut("stop the jeep?")).toBe(false);
    expect(isOptIn("start")).toBe(true);
    expect(wantsHuman("can I talk to a real person")).toBe(true);
    expect(wantsHuman("onnu vilikkamo")).toBe(true);
    expect(wantsHuman("price of jeep")).toBe(false);
    expect(smallTalk("Hi")).toBe("greeting");
    expect(smallTalk("thank you so much")).toBe("thanks");
    expect(smallTalk("jeep price")).toBeNull();
    const now = Date.now();
    expect(isRepeat("Price?", [{ text: "price", at: now - 1000 }], now)).toBe(true);
    expect(isRepeat("Price?", [{ text: "price", at: now - 10 * 60_000 }], now)).toBe(false);
  });
});

describe("lead scoring", () => {
  it("one message can never make a hot lead", () => {
    const s = mergeSignals({}, { asked_price: true, asked_delivery: true, wants_to_buy: true, products: 1, chose_product: true, gave_location: true });
    const r = nextLead({ stage: "new", score: 0, locked: false }, s, 1);
    expect(r.stage).toBe("interested");
    expect(r.score).toBeGreaterThan(50);
  });
  it("several messages with buying signals reach hot, then ready", () => {
    let s = mergeSignals({}, { products: 1, asked_price: true });
    expect(nextLead({ stage: "new", score: 0, locked: false }, s, 1).stage).toBe("interested");
    s = mergeSignals(s, { asked_delivery: true, asked_emi: true });
    expect(nextLead({ stage: "interested", score: 30, locked: false }, s, 3).stage).toBe("hot");
    s = mergeSignals(s, { chose_product: true, gave_location: true, wants_to_buy: true });
    expect(nextLead({ stage: "hot", score: 55, locked: false }, s, 5).stage).toBe("ready");
  });
  it("never moves backwards, respects locks and converted", () => {
    expect(nextLead({ stage: "hot", score: 60, locked: false }, { products: 1 }, 4).stage).toBe("hot");
    expect(nextLead({ stage: "new", score: 5, locked: true }, { wants_to_buy: true, products: 1 }, 9)).toEqual({ stage: "new", score: 5 });
    expect(nextLead({ stage: "converted", score: 90, locked: false }, { not_interested: true }, 9).stage).toBe("converted");
    expect(nextLead({ stage: "interested", score: 30, locked: false }, { not_interested: true, products: 1 }, 4).stage).toBe("lost");
    expect(stageFor(scoreLead({}, 1), {}, 1)).toBe("new");
  });
  it("reports only when priority rises", () => {
    const all = { interested: true, hot: true, ready: true };
    expect(shouldReport("interested", null, all)).toBe(true);
    expect(shouldReport("interested", "interested", all)).toBe(false);
    expect(shouldReport("hot", "interested", all)).toBe(true);
    expect(shouldReport("interested", "hot", all)).toBe(false);
    expect(shouldReport("new", null, all)).toBe(false);
    expect(shouldReport("hot", null, { ...all, hot: false })).toBe(false);
  });
});

describe("product matching", () => {
  const catalog = [
    product({ name: "Mahindra Thar Kids Jeep", cat: "Electric Jeeps & Cars", price: 1800000 }),
    product({ name: "Vespa Style Kids Scooter", cat: "Electric Scooters", price: 900000 }),
    product({ name: "Hero Sprint 24 Gear Cycle", cat: "Bicycles", price: 1200000 }),
    product({ name: "Police Bike", cat: "Electric Bikes", price: 1100000, stock: 0 }),
  ];
  it("maps categories and hints", () => {
    expect(mainCategoryOf(catalog[0])).toBe("jeep_car");
    expect(mainCategoryOf(catalog[1])).toBe("scooter");
    expect(mainCategoryOf(catalog[2])).toBe("cycles");
    expect(hintFromText("do you have a vespa?")).toBe("scooter");
  });
  it("finds products by words and category", () => {
    expect(findCandidates(catalog, { text: "thar jeep price?" })[0].product.name).toContain("Thar");
    expect(findCandidates(catalog, { text: "scooter venam" }).map((c) => c.product.name)).toEqual(["Vespa Style Kids Scooter"]);
    expect(findCandidates(catalog, { text: "hello" })).toEqual([]);
    expect(findCandidates(catalog, { text: "കുട്ടികൾക്കുള്ള സൈക്കിൾ ഉണ്ടോ?" })[0].product.name).toContain("Cycle");
    expect(findCandidates(catalog, { text: "send me the website link for the police thing" })[0].product.name).toBe("Police Bike");
  });
  it("reads budgets", () => {
    expect(budgetFrom("under 15000")).toBe(15000);
    expect(budgetFrom("budget 12k")).toBe(12000);
    expect(budgetFrom("₹9,500 max")).toBe(9500);
    expect(budgetFrom("3 years old")).toBeNull();
  });
  it("exact match needs words from the product itself", () => {
    expect(isExactMatch("THAR 4x4 Mahindra", catalog[0])).toBe(true);
    expect(isExactMatch("red ride on", catalog[0])).toBe(false);
  });
});

describe("product card", () => {
  const p = product({ name: "Thar Jeep", cat: "Jeeps", mrp: 2000000, price: 1500000 });
  it("builds a caption from catalogue data only, no link by default", () => {
    const cfg = parseCardConfig({});
    const c = buildCaption(p, cfg, "https://www.kingday.in");
    expect(c).toContain("🚙 *THAR JEEP*");
    expect(c).toContain("💰 MRP: ~₹20,000~");
    expect(c).toContain("🔥 Offer: *₹15,000*");
    expect(c).not.toContain("http");
    expect(c.trim().endsWith("KING DAY")).toBe(true);
  });
  it("adds the link only in link mode and hides prices when asked", () => {
    const c = buildCaption(p, parseCardConfig({ mode: "image_details_link", show_link: true, show_mrp: false }), "https://www.kingday.in");
    expect(c).toContain("https://www.kingday.in/products/thar-jeep");
    expect(c).not.toContain("MRP");
    expect(buildCaption(p, parseCardConfig({ mode: "image" }), "x")).toBe("🚙 *THAR JEEP*");
  });
  it("prefers chosen spec labels", () => {
    expect(pickFeatures(p, 2, ["Weight"])).toEqual(["Weight capacity: 30 kg", "12V battery"]);
  });
  it("fills placeholders and template params", () => {
    expect(fillPlaceholders("Hi {name}, {product}", { name: "Anu", product: "Jeep" })).toBe("Hi Anu, Jeep");
    expect(placeholderParams("Hi {name}, {product} {x}", { name: "Anu", product: "Jeep" })).toEqual(["Anu", "Jeep", "-"]);
  });
});

describe("lead report and settings", () => {
  it("formats the alert with priority", () => {
    const t = buildLeadReport({
      name: "Anu", waId: "919800000001", location: "Kozhikode", stage: "ready", score: 82, product: "Thar Jeep", price: 1500000,
      summary: "Wants a jeep for 4 year old", questions: ["delivery?"], intent: "purchase", lastMessage: "book it", action: "Call now", link: "https://x/admin",
    });
    expect(t).toContain("KING DAY – NEW LEAD ALERT");
    expect(t).toContain("👤 *Anu* · Ready to Buy (82/100)");
    expect(t).toContain("📞 https://wa.me/919800000001");
    expect(t).toContain("🛒 *Product & Price*\nThar Jeep – ₹15,000");
    expect(t).toContain("📝 *Customer Overview*\nWants a jeep for 4 year old");
    expect(t).toContain("❓ *Customer Asked*\n• delivery?");
    expect(t).toContain("Priority: *Immediate*");
  });
  it("falls back to safe defaults (AI off, voice off)", () => {
    const s = parseAiSettings({ agent: { enabled: "yes" } });
    expect(s.agent.enabled).toBe(false);
    expect(s.voice.enabled).toBe(false);
    expect(parseAiSettings({ main_number: { number: "+91 94959 02904" } }).main_number.number).toBe("919495902904");
  });
});

import { isBroadCategoryAsk, numberPick, sectionListMessage, sectionProducts } from "@/features/wa/product-match";
import { isWeakEnglish, knownLanguage, pickLanguage } from "@/features/wa/rules";

describe("section list (whole category)", () => {
  const jeeps = [
    product({ name: "Thar Jeep 12V", cat: "Jeep", price: 1800000 }),
    product({ name: "Mini Jeep 6V", cat: "Jeep", price: 900000 }),
    product({ name: "Monster Jeep 24V", cat: "Jeep", price: 3200000, stock: 0 }),
    product({ name: "Lambo Car", cat: "Car", price: 2500000 }),
    product({ name: "Vespa Classic", cat: "Scooter", price: 800000 }),
  ];
  it("detects broad section asks, not specific products", () => {
    expect(isBroadCategoryAsk("jeep")).toBe("jeep_car");
    expect(isBroadCategoryAsk("jeep undo?")).toBe("jeep_car");
    expect(isBroadCategoryAsk("ജീപ്പ് ഉണ്ടോ")).toBe("jeep_car");
    expect(isBroadCategoryAsk("show all electric cycles")).toBe("cycles");
    expect(isBroadCategoryAsk("thar jeep price")).toBeNull();
    expect(isBroadCategoryAsk("delivery time")).toBeNull();
  });
  it("lists every model of the section, in stock first, cheapest first", () => {
    const list = sectionProducts(jeeps, "jeep_car");
    expect(list.map((p) => p.name)).toEqual(["Mini Jeep 6V", "Thar Jeep 12V", "Lambo Car", "Monster Jeep 24V"]);
    const msg = sectionListMessage(list, "jeep_car", "manglish");
    expect(msg.ids).toHaveLength(4);
    expect(msg.text).toContain("4 models");
    expect(msg.text).toContain("1. *Mini Jeep 6V* – Rs 9,000");
    expect(msg.text).toContain("stock illa");
    expect(sectionListMessage(list, "jeep_car", "ml").text).toContain("ജീപ്പ്");
  });
  it("reads number picks only", () => {
    expect(numberPick("2", 5)).toEqual([2]);
    expect(numberPick("1 and 3", 5)).toEqual([1, 3]);
    expect(numberPick("no 4 venam", 5)).toEqual([4]);
    expect(numberPick("9", 5)).toBeNull();
    expect(numberPick("4 vayassulla kunjinu", 5)).toBeNull();
  });
});

describe("reply language without asking", () => {
  it("ignores ad pre-filled English and greetings", () => {
    expect(isWeakEnglish("Hello! Can I get more info on this?")).toBe(true);
    expect(isWeakEnglish("hi")).toBe(true);
    expect(isWeakEnglish("I would like to buy a jeep for my son who is four")).toBe(false);
  });
  it("starts Indian numbers in Malayalam, mirrors the customer after that", () => {
    expect(pickLanguage("Hello! Can I get more info on this?", { known: null, waId: "919846858479" })).toBe("ml");
    expect(pickLanguage("hi", { known: "manglish", waId: "919846858479" })).toBe("manglish");
    expect(pickLanguage("jeep undo ethra aanu vila", { known: null, waId: "919846858479" })).toBe("manglish");
    expect(pickLanguage("ജീപ്പ് ഉണ്ടോ", { known: null, waId: "919846858479" })).toBe("ml");
    expect(pickLanguage("Do you deliver to Dubai and how long does it take?", { known: "ml", waId: "971500000000" })).toBe("en");
    expect(pickLanguage("hi", { known: null, waId: "971500000000" })).toBe("en");
  });
  it("learns the language from earlier messages", () => {
    expect(knownLanguage(["Hello! Can I get more info on this?", "vila ethra aanu"])).toBe("manglish");
    expect(knownLanguage(["hi"])).toBeNull();
  });
});

describe("whatsapp orders and keyword lists", () => {
  it("reads buy intent, address and builds a UPI link", async () => {
    const { isBuyIntent, parseDetails, upiLink } = await import("@/features/wa/orders");
    expect(isBuyIntent("ithu venam, order cheyyam")).toBe(true);
    expect(isBuyIntent("ഇത് വാങ്ങണം")).toBe(true);
    expect(isBuyIntent("what is the price")).toBe(false);
    expect(parseDetails("Anu\nRose Villa, Feroke, Kozhikode 673631", null)).toEqual({ name: "Anu", address: "Rose Villa, Feroke, Kozhikode 673631", pincode: "673631" });
    expect(parseDetails("near the school", "X")).toBeNull();
    expect(upiLink({ upiId: "kd@okaxis", payee: "KING DAY", amount: 249900, ref: "WA01001" })).toContain("am=2499.00");
  });
  it("finds every product with the word in its title, Malayalam too", async () => {
    const { keywordProducts } = await import("@/features/wa/product-match");
    const list = [
      product({ name: "JCB Excavator Ride On", cat: "Toys", price: 900000 }),
      product({ name: "Mini Excavator Kids", cat: "Toys", price: 700000 }),
      product({ name: "JCB Toy Truck", cat: "Toys", price: 150000 }),
      product({ name: "Thar Jeep", cat: "Jeeps", price: 1500000 }),
    ];
    expect(keywordProducts(list, "jcb undo")?.list.length).toBe(3);
    expect(keywordProducts(list, "ജെസിബി ഉണ്ടോ")?.list.length).toBe(3);
    expect(keywordProducts(list, "what is your shop address and timing tomorrow please tell me")).toBeNull();
  });
});

describe("replyLang", () => {
  it("answers Manglish in Malayalam and keeps English", async () => {
    const { replyLang } = await import("@/features/wa/rules");
    expect(replyLang("manglish")).toBe("ml");
    expect(replyLang("ml")).toBe("ml");
    expect(replyLang("en")).toBe("en");
  });
});
