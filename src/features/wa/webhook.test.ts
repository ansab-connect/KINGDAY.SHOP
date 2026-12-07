import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { parseWebhook, toWaId, verifySignature } = await import("@/lib/whatsapp-cloud");
const { inQuietHours, quietEnd } = await import("@/features/wa/automations");

const payload = {
  object: "whatsapp_business_account",
  entry: [
    {
      changes: [
        {
          field: "messages",
          value: {
            metadata: { phone_number_id: "111" },
            contacts: [{ wa_id: "919800000001", profile: { name: "Anu" } }],
            messages: [
              { from: "919800000001", id: "wamid.A", timestamp: "1765100000", type: "text", text: { body: "jeep price?" } },
              { from: "919800000001", id: "wamid.B", timestamp: "1765100001", type: "image", image: { id: "12345678", mime_type: "image/jpeg", caption: "this one" } },
              { from: "919800000001", id: "wamid.C", timestamp: "1765100002", type: "audio", audio: { id: "87654321", mime_type: "audio/ogg; codecs=opus" } },
              { from: "919800000001", id: "wamid.D", timestamp: "1765100003", type: "location", location: { latitude: 11.25, longitude: 75.79, name: "Kozhikode" } },
            ],
            statuses: [{ id: "wamid.OUT", status: "delivered", recipient_id: "919800000001" }],
          },
        },
        { field: "messages", value: { metadata: { phone_number_id: "999" }, messages: [{ from: "1", id: "x", type: "text", text: { body: "other number" } }] } },
      ],
    },
  ],
};

describe("WhatsApp webhook", () => {
  it("parses text, image, voice, location and statuses for our number only", () => {
    const { messages, statuses } = parseWebhook(payload, "111");
    expect(messages.map((m) => m.id)).toEqual(["wamid.A", "wamid.B", "wamid.C", "wamid.D"]);
    expect(messages[0]).toMatchObject({ waId: "919800000001", profileName: "Anu", text: "jeep price?", type: "text" });
    expect(messages[1]).toMatchObject({ mediaId: "12345678", text: "this one", type: "image" });
    expect(messages[2].mediaId).toBe("87654321");
    expect(messages[3].location?.name).toBe("Kozhikode");
    expect(statuses).toEqual([{ id: "wamid.OUT", status: "delivered", recipient: "919800000001", error: null }]);
    expect(parseWebhook({ nonsense: true })).toEqual({ messages: [], statuses: [] });
  });

  it("accepts only Meta's signature over the raw body", () => {
    const body = JSON.stringify(payload);
    const sig = `sha256=${createHmac("sha256", "s3cret").update(body).digest("hex")}`;
    expect(verifySignature(body, sig, "s3cret")).toBe(true);
    expect(verifySignature(body + " ", sig, "s3cret")).toBe(false);
    expect(verifySignature(body, sig, "other")).toBe(false);
    expect(verifySignature(body, null, "s3cret")).toBe(false);
    expect(verifySignature(body, sig, undefined)).toBe(false);
  });

  it("normalises Indian numbers", () => {
    expect(toWaId("98468 58479")).toBe("919846858479");
    expect(toWaId("+91 98468-58479")).toBe("919846858479");
    expect(toWaId("09846858479")).toBe("919846858479");
    expect(toWaId("123")).toBeNull();
  });
});

describe("automation timing", () => {
  it("quiet hours wrap past midnight (IST)", () => {
    const ist = (h: number) => new Date(Date.UTC(2026, 11, 7, h, 0) - 5.5 * 3600_000);
    expect(inQuietHours(21, 9, ist(22))).toBe(true);
    expect(inQuietHours(21, 9, ist(3))).toBe(true);
    expect(inQuietHours(21, 9, ist(12))).toBe(false);
    const end = quietEnd(9, ist(22));
    expect(end.getTime()).toBe(Date.UTC(2026, 11, 8, 9, 0) - 5.5 * 3600_000);
  });
});
