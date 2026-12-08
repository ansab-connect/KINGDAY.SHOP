import { describe, expect, it } from "vitest";
import { shopContactLine, withShopContact } from "@/features/wa/shop-contact";

const n = { phone: "+91 97459 39660", whatsapp: "919495902904" };

describe("shop contact line", () => {
  it("adds the call and WhatsApp numbers under a reply", () => {
    expect(withShopContact("Hello!", n)).toBe("Hello!\n\n📞 KING DAY Call: +91 97459 39660\n💬 WhatsApp: wa.me/919495902904");
  });
  it("uses one line when call and WhatsApp are the same number", () => {
    expect(shopContactLine({ phone: "9495902904", whatsapp: "919495902904" })).toBe("📞 KING DAY Call / WhatsApp: +91 94959 02904\nwa.me/919495902904");
  });
  it("doesn't repeat a number the message already gives", () => {
    expect(withShopContact("Call us on 94959 02904", n)).toBe("Call us on 94959 02904");
  });
  it("leaves the message alone when no numbers are set or it would be too long", () => {
    expect(withShopContact("Hi", { phone: "", whatsapp: "" })).toBe("Hi");
    expect(withShopContact("x".repeat(4090), n)).toBe("x".repeat(4090));
  });
});
