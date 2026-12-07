import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AI_SETTINGS_KEY, parseAiSettings, type AiSettings } from "@/features/wa/settings";
import type { GeminiUsage } from "@/lib/gemini";
import type { InboundMessage } from "@/lib/whatsapp-cloud";

/** Server-side data access for the WhatsApp worker (service-role client: always authorise first). */

export type Admin = SupabaseClient;

export type Contact = {
  id: string;
  wa_id: string;
  user_id: string | null;
  name: string | null;
  profile_name: string | null;
  location: string | null;
  language: "en" | "ml" | "manglish";
  stage: "new" | "interested" | "hot" | "ready" | "converted" | "lost" | "follow_up";
  score: number;
  score_locked: boolean;
  ai_mode: "ai" | "manual" | "paused";
  assigned_to: string | null;
  signals: Record<string, unknown>;
  interests: Record<string, { price: number; in_stock: boolean; at: string; name?: string }>;
  questions: string[];
  summary: string | null;
  intent: string | null;
  first_contact_at: string;
  last_contact_at: string;
  last_inbound_at: string | null;
  message_count: number;
  visit_count: number;
  opted_in: boolean;
  opted_out_at: string | null;
  last_reported_stage: string | null;
  converted_at: string | null;
};

export async function loadSettings(admin: Admin): Promise<AiSettings> {
  const { data } = await admin.from("store_settings").select("value").eq("key", AI_SETTINGS_KEY).maybeSingle();
  return parseAiSettings((data as { value?: unknown } | null)?.value);
}

export async function log(admin: Admin, level: "info" | "warn" | "error", source: string, message: string, meta: Record<string, unknown> = {}) {
  await admin.from("ai_logs").insert({ level, source: source.slice(0, 40), message: message.slice(0, 1000), meta }).then(() => undefined, () => undefined);
}

// Rough "if it were paid" price per million tokens (USD) for the cost page. The free tier costs 0.
const PRICE_PER_M: { match: RegExp; inUsd: number; outUsd: number }[] = [
  { match: /flash-lite/, inUsd: 0.1, outUsd: 0.4 },
  { match: /flash/, inUsd: 0.3, outUsd: 2.5 },
  { match: /pro/, inUsd: 1.25, outUsd: 10 },
];
export function estimateCostMicro(u: GeminiUsage): number {
  const p = PRICE_PER_M.find((x) => x.match.test(u.model)) ?? PRICE_PER_M[0];
  return Math.round(u.tokensIn * p.inUsd + u.tokensOut * p.outUsd); // tokens × $/M = micro-dollars
}

export async function recordUsage(admin: Admin, feature: string, u: GeminiUsage | undefined) {
  if (!u) return;
  await admin.rpc("ai_usage_add", { p_feature: feature, p_model: u.model, p_in: u.tokensIn, p_out: u.tokensOut, p_cost_micro: estimateCostMicro(u) }).then(() => undefined, () => undefined);
}

export async function aiCallsToday(admin: Admin): Promise<number> {
  const day = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const { data } = await admin.from("ai_usage_daily").select("calls").eq("day", day);
  return ((data ?? []) as { calls: number }[]).reduce((s, r) => s + r.calls, 0);
}

/** Finds an existing website/billing customer with this mobile (last 10 digits). */
async function customerFor(admin: Admin, waId: string): Promise<{ id: string; name: string | null } | null> {
  const last10 = waId.slice(-10);
  const { data } = await admin.from("profiles").select("id, full_name, phone").ilike("phone", `%${last10.slice(0, 5)}%${last10.slice(5)}%`).limit(5);
  const hit = ((data ?? []) as { id: string; full_name: string | null; phone: string | null }[]).find((p) => (p.phone ?? "").replace(/\D/g, "").endsWith(last10));
  return hit ? { id: hit.id, name: hit.full_name } : null;
}

/** Creates or updates the lead profile for an incoming message. Returns the contact. */
export async function touchContact(admin: Admin, m: Pick<InboundMessage, "waId" | "profileName" | "timestamp">): Promise<Contact | null> {
  const at = new Date(m.timestamp).toISOString();
  const { data: existing } = await admin.from("wa_contacts").select("*").eq("wa_id", m.waId).maybeSingle();
  if (existing) {
    const c = existing as Contact;
    const returning = Date.now() - new Date(c.last_contact_at).getTime() > 24 * 3600_000;
    const { data } = await admin
      .from("wa_contacts")
      .update({
        last_contact_at: at,
        last_inbound_at: at,
        message_count: c.message_count + 1,
        visit_count: c.visit_count + (returning ? 1 : 0),
        profile_name: m.profileName ?? c.profile_name,
      })
      .eq("id", c.id)
      .select("*")
      .single();
    return (data as Contact) ?? c;
  }
  const customer = await customerFor(admin, m.waId).catch(() => null);
  const { data, error } = await admin
    .from("wa_contacts")
    .upsert(
      {
        wa_id: m.waId,
        profile_name: m.profileName,
        name: customer?.name ?? null,
        user_id: customer?.id ?? null,
        first_contact_at: at,
        last_contact_at: at,
        last_inbound_at: at,
        message_count: 1,
      },
      { onConflict: "wa_id" },
    )
    .select("*")
    .single();
  if (error) return null;
  return data as Contact;
}

/** Contact for an outgoing-only number (e.g. automations, the main number). */
export async function contactByWaId(admin: Admin, waId: string): Promise<Contact | null> {
  const { data } = await admin.from("wa_contacts").select("*").eq("wa_id", waId).maybeSingle();
  return (data as Contact) ?? null;
}

export type StoredMessage = {
  id: string;
  direction: "in" | "out" | "note";
  sender: string;
  kind: string;
  body: string | null;
  media_id: string | null;
  wa_message_id: string | null;
  product_ids: string[];
  meta: Record<string, unknown>;
  created_at: string;
};

export async function recentMessages(admin: Admin, contactId: string, limit = 12): Promise<StoredMessage[]> {
  const { data } = await admin
    .from("wa_messages")
    .select("id, direction, sender, kind, body, media_id, wa_message_id, product_ids, meta, created_at")
    .eq("contact_id", contactId)
    .neq("direction", "note")
    .order("created_at", { ascending: false })
    .limit(limit);
  return ((data ?? []) as StoredMessage[]).reverse();
}

export async function saveOutgoing(
  admin: Admin,
  contactId: string,
  m: { sender: "ai" | "staff" | "system" | "automation"; kind?: string; body: string | null; mediaUrl?: string | null; waMessageId?: string | null; status: "sent" | "failed" | "skipped" | "queued"; error?: string | null; productIds?: string[]; meta?: Record<string, unknown>; createdBy?: string | null },
) {
  await admin.from("wa_messages").insert({
    contact_id: contactId,
    direction: "out",
    sender: m.sender,
    kind: m.kind ?? "text",
    body: m.body?.slice(0, 4096) ?? null,
    media_url: m.mediaUrl ?? null,
    wa_message_id: m.waMessageId ?? null,
    status: m.status,
    error: m.error?.slice(0, 500) ?? null,
    product_ids: m.productIds ?? [],
    meta: m.meta ?? {},
    created_by: m.createdBy ?? null,
  });
  if (m.status === "sent") await admin.from("wa_contacts").update({ last_contact_at: new Date().toISOString() }).eq("id", contactId);
}

/** Queues a job; a duplicate dedupe key is silently ignored. */
export async function queueJob(
  admin: Admin,
  job: { kind: "reply" | "lead_report" | "automation" | "campaign" | "follow_up"; contactId?: string | null; payload?: Record<string, unknown>; dedupeKey?: string; runAt?: Date },
): Promise<boolean> {
  const { error } = await admin.from("wa_jobs").insert({
    kind: job.kind,
    contact_id: job.contactId ?? null,
    payload: job.payload ?? {},
    dedupe_key: job.dedupeKey ?? null,
    run_at: (job.runAt ?? new Date()).toISOString(),
  });
  return !error;
}

/** True when the customer wrote in the last 24 h (free-form messages allowed). */
export function inServiceWindow(c: Pick<Contact, "last_inbound_at">, now = Date.now()): boolean {
  return Boolean(c.last_inbound_at) && now - new Date(c.last_inbound_at!).getTime() < 23.5 * 3600_000;
}
