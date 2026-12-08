import { z } from "zod";

/**
 * AI WhatsApp settings: one store_settings row ("ai.settings", not public). Secrets are NOT here:
 * tokens live in environment variables (see src/lib/whatsapp-cloud.ts).
 */
export const AI_SETTINGS_KEY = "ai.settings";

const digits = z.string().trim().transform((s) => s.replace(/\D/g, "")).pipe(z.string().regex(/^$|^[0-9]{10,15}$/, "Enter a phone number with country code"));

export const aiSettingsSchema = z.object({
  agent: z
    .object({
      enabled: z.boolean().default(false),
      /** Name the assistant uses for itself. */
      name: z.string().trim().max(40).default("KING DAY Assistant"),
      persona: z.string().trim().max(1500).default(""),
      greeting: z.string().trim().max(500).default(""),
      /** Sent when the AI cannot answer (AI down, daily limit, handover). */
      fallback: z.string().trim().max(500).default("Thank you for your message! Our KING DAY team will reply to you shortly."),
      handover_message: z.string().trim().max(500).default("Sure — I'm connecting you to our KING DAY team. Someone will reply here shortly."),
      max_products_per_reply: z.number().int().min(0).max(5).default(3),
      /** Daily cap on AI calls (protects the free tier). */
      daily_ai_limit: z.number().int().min(10).max(100000).default(900),
      model: z.string().trim().max(80).default(""),
      reply_delay_seconds: z.number().int().min(0).max(30).default(0),
      read_receipts: z.boolean().default(true),
    })
    .prefault({}),
  business: z
    .object({
      about: z.string().trim().max(3000).default(""),
      delivery: z.string().trim().max(2000).default(""),
      warranty: z.string().trim().max(2000).default(""),
      emi: z.string().trim().max(2000).default(""),
      hours: z.string().trim().max(300).default(""),
      address: z.string().trim().max(500).default(""),
      website: z.string().trim().max(200).default("https://www.kingday.in"),
    })
    .prefault({}),
  main_number: z
    .object({
      enabled: z.boolean().default(false),
      number: digits.default(""),
      /** Approved Meta template used when the main number hasn't messaged the AI number in 24 h. */
      template: z.string().trim().regex(/^$|^[a-z0-9_]{1,512}$/).default(""),
      template_language: z.string().trim().max(10).default("en"),
      notify_interested: z.boolean().default(true),
      notify_hot: z.boolean().default(true),
      notify_ready: z.boolean().default(true),
      notify_handover: z.boolean().default(true),
    })
    .prefault({}),
  automations: z
    .object({
      enabled: z.boolean().default(false),
      /** Quiet hours (IST): no automatic messages between these hours. */
      quiet_start: z.number().int().min(0).max(23).default(21),
      quiet_end: z.number().int().min(0).max(23).default(9),
    })
    .prefault({}),
  /** AI takes small orders itself and sends a UPI QR; bigger items go to the team. */
  orders: z
    .object({
      enabled: z.boolean().default(false),
      max_price_rupees: z.number().int().min(100).max(100000).default(5000),
      upi_id: z.string().trim().regex(/^$|^[\w.\-]{2,256}@[a-zA-Z][\w.\-]{1,64}$/, "Enter a UPI ID like kingday@okaxis").default(""),
      payee_name: z.string().trim().max(60).default("KING DAY"),
      shipping_rupees: z.number().int().min(0).max(5000).default(0),
      /** Products cheaper than this ship free (0 = the charge always applies). */
      free_below_rupees: z.number().int().min(0).max(100000).default(4000),
      /** Shown under the payment details (e.g. "Delivery in 3–5 days"). */
      note: z.string().trim().max(300).default("🚚 All Kerala FREE delivery for products under ₹4,000"),
    })
    .prefault({}),
  /** Keeps the database small: chat lines older than this are deleted (customer profile stays). */
  storage: z
    .object({
      message_days: z.number().int().min(20).max(730).default(20),
    })
    .prefault({}),
  voice: z
    .object({
      /** Voice replies stay OFF unless a free TTS endpoint is configured (VOICE_TTS_URL). */
      enabled: z.boolean().default(false),
    })
    .prefault({}),
});

export type AiSettings = z.infer<typeof aiSettingsSchema>;

export function parseAiSettings(raw: unknown): AiSettings {
  const r = aiSettingsSchema.safeParse(raw ?? {});
  return r.success ? r.data : aiSettingsSchema.parse({});
}

export const STAGES = ["new", "interested", "hot", "ready", "converted", "lost", "follow_up"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = {
  new: "New Lead",
  interested: "Interested Lead",
  hot: "Hot Lead",
  ready: "Ready to Buy",
  converted: "Converted",
  lost: "Lost",
  follow_up: "Follow-up Required",
};
export const isStage = (v: unknown): v is Stage => typeof v === "string" && (STAGES as readonly string[]).includes(v);

export const KNOWLEDGE_KINDS = ["business", "product", "pricing", "warranty", "delivery", "emi", "faq", "instruction", "correction", "document"] as const;
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];

/** Training modules: the whole shop + one per main product section (same keys as product-match). */
/** Training modules live in the ai_modules table (staff add their own); these are the built-in ones. */
export const MODULE_KEY = /^[a-z0-9_]{2,40}$/;
export type AiModule = { key: string; name: string; description: string; keywords: string; sort: number; is_active: boolean };
export const moduleKeywords = (m: Pick<AiModule, "keywords">) => m.keywords.split(",").map((w) => w.trim().toLowerCase()).filter((w) => w.length >= 2);
export const KNOWLEDGE_MODULES = ["general", "jeep_car", "scooter", "bike", "toys", "cycles"] as const;
export type KnowledgeModule = (typeof KNOWLEDGE_MODULES)[number];
export const MODULE_LABEL: Record<KnowledgeModule, string> = {
  general: "General (whole shop)", jeep_car: "Jeep / Car", scooter: "Scooter / Vespa", bike: "Bike", toys: "Toys", cycles: "Cycles",
};

export const AUTOMATIONS = [
  { key: "abandoned_cart", label: "Abandoned cart recovery" },
  { key: "checkout_recovery", label: "Checkout recovery" },
  { key: "payment_failed", label: "Payment failure follow-up" },
  { key: "price_drop", label: "Price drop alerts" },
  { key: "back_in_stock", label: "Back-in-stock alerts" },
  { key: "follow_up", label: "Lead follow-ups" },
  { key: "retention", label: "Customer retention" },
  { key: "new_product", label: "New product campaign" },
  { key: "special_offer", label: "Special offer campaign" },
] as const;
export type AutomationKey = (typeof AUTOMATIONS)[number]["key"];
