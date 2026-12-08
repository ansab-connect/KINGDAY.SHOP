import "server-only";
import { createClient } from "@/lib/supabase/server";
import { AI_SETTINGS_KEY, parseAiSettings, type Stage } from "@/features/wa/settings";
import type { Contact } from "@/features/wa/store";
import { createAdminClient } from "@/lib/supabase/admin";

/** Admin reads (signed-in user's session: RLS decides). Paginated, only the columns needed. */

export const PAGE_SIZE = 30;

export type ContactRow = Pick<
  Contact,
  "id" | "wa_id" | "name" | "profile_name" | "location" | "stage" | "score" | "ai_mode" | "assigned_to" | "intent" | "last_contact_at" | "first_contact_at" | "message_count" | "visit_count" | "language" | "opted_in" | "interests" | "summary"
> & { starred: boolean; follow_up_at: string | null; sale_amount: number | null; converted_at: string | null; last_inbound_at: string | null; user_id: string | null };

const CONTACT_COLS = "id, wa_id, name, profile_name, location, stage, score, ai_mode, assigned_to, intent, last_contact_at, first_contact_at, message_count, visit_count, language, opted_in, interests, summary, starred, follow_up_at, sale_amount, converted_at, last_inbound_at, user_id";

export type ContactFilter = { q?: string; stage?: string; mode?: string; segment?: string; assigned?: string; page?: number; from?: string; to?: string; product?: string; starred?: boolean };

export async function listContacts(f: ContactFilter) {
  const supabase = await createClient();
  const page = Math.max(1, f.page ?? 1);
  let q = supabase.from("wa_contacts").select(CONTACT_COLS, { count: "exact" });
  if (f.q) {
    const t = f.q.replace(/[%,()]/g, " ").trim().slice(0, 60);
    q = q.or(`name.ilike.%${t}%,profile_name.ilike.%${t}%,wa_id.ilike.%${t.replace(/\D/g, "") || t}%,location.ilike.%${t}%`);
  }
  if (f.starred) q = q.eq("starred", true);
  if (f.stage) q = q.eq("stage", f.stage);
  if (f.mode) q = q.eq("ai_mode", f.mode);
  if (f.assigned) q = f.assigned === "none" ? q.is("assigned_to", null) : q.eq("assigned_to", f.assigned);
  if (f.segment === "repeat") q = q.gt("visit_count", 1);
  if (f.segment === "attention") q = q.eq("intent", "needs_human");
  if (f.segment === "followup") q = q.not("follow_up_at", "is", null);
  if (f.from) q = q.gte("first_contact_at", f.from);
  if (f.to) q = q.lte("first_contact_at", `${f.to}T23:59:59.999`);
  if (f.product) q = q.not(`interests->${f.product.replace(/[^0-9a-f-]/gi, "")}`, "is", null);
  const { data, count, error } = await q.order("last_contact_at", { ascending: false }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  return { rows: (data ?? []) as ContactRow[], total: count ?? 0, page, error: error?.message ?? null };
}

export async function stageCounts(): Promise<Record<Stage | "all" | "repeat" | "attention", number>> {
  const supabase = await createClient();
  const { data } = await supabase.from("wa_contacts").select("stage, visit_count, intent");
  const out = { all: 0, new: 0, interested: 0, hot: 0, ready: 0, converted: 0, lost: 0, follow_up: 0, repeat: 0, attention: 0 };
  for (const r of (data ?? []) as { stage: Stage; visit_count: number; intent: string | null }[]) {
    out.all++;
    out[r.stage]++;
    if (r.visit_count > 1) out.repeat++;
    if (r.intent === "needs_human") out.attention++;
  }
  return out;
}

export async function getContact(id: string) {
  const supabase = await createClient();
  const [{ data: c }, { data: msgs }] = await Promise.all([
    supabase.from("wa_contacts").select("*").eq("id", id).maybeSingle(),
    supabase.from("wa_messages").select("id, direction, sender, kind, body, media_url, status, error, product_ids, meta, created_at, created_by").eq("contact_id", id).order("created_at", { ascending: false }).limit(150),
  ]);
  type Msg = { id: string; direction: "in" | "out" | "note"; sender: string; kind: string; body: string | null; media_url: string | null; status: string; error: string | null; product_ids: string[]; meta: Record<string, unknown>; created_at: string; created_by: string | null };
  return { contact: c as (Contact & Record<string, unknown>) | null, messages: ((msgs ?? []) as Msg[]).reverse() };
}

/** The chats just above and below this one in the Inbox list (newest first), for Back / Next. */
export async function chatNeighbours(lastContactAt: string | null): Promise<{ newer: string | null; older: string | null }> {
  if (!lastContactAt) return { newer: null, older: null };
  const supabase = await createClient();
  const [{ data: n }, { data: o }] = await Promise.all([
    supabase.from("wa_contacts").select("id").gt("last_contact_at", lastContactAt).order("last_contact_at", { ascending: true }).limit(1).maybeSingle(),
    supabase.from("wa_contacts").select("id").lt("last_contact_at", lastContactAt).order("last_contact_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  return { newer: (n as { id: string } | null)?.id ?? null, older: (o as { id: string } | null)?.id ?? null };
}

/** Staff who may work on WhatsApp leads (for assignment). */
export async function waStaff(): Promise<{ id: string; name: string }[]> {
  const admin = createAdminClient();
  const { data: roles } = await admin.from("user_roles").select("user_id, role").in("role", ["super_admin", "admin", "staff"]);
  const ids = [...new Set(((roles ?? []) as { user_id: string }[]).map((r) => r.user_id))];
  if (!ids.length) return [];
  const { data: profiles } = await admin.from("profiles").select("id, full_name").in("id", ids);
  return ((profiles ?? []) as { id: string; full_name: string | null }[]).map((p) => ({ id: p.id, name: p.full_name || "Staff" })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function getAiSettings() {
  const admin = createAdminClient();
  const { data } = await admin.from("store_settings").select("value").eq("key", AI_SETTINGS_KEY).maybeSingle();
  return parseAiSettings((data as { value?: unknown } | null)?.value);
}

export async function usageSince(days: number) {
  const supabase = await createClient();
  const from = new Date(Date.now() - days * 86400_000).toISOString().slice(0, 10);
  const { data } = await supabase.from("ai_usage_daily").select("day, feature, model, calls, tokens_in, tokens_out, est_cost_micro").gte("day", from).order("day", { ascending: false });
  return (data ?? []) as { day: string; feature: string; model: string; calls: number; tokens_in: number; tokens_out: number; est_cost_micro: number }[];
}

export async function messageStats(days: number) {
  const supabase = await createClient();
  const from = new Date(Date.now() - days * 86400_000).toISOString();
  const { data } = await supabase.from("wa_messages").select("direction, sender, status, created_at").gte("created_at", from).limit(20000);
  const rows = (data ?? []) as { direction: string; sender: string; status: string; created_at: string }[];
  const by = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
  return {
    inbound: by((r) => r.direction === "in"),
    ai: by((r) => r.sender === "ai"),
    staff: by((r) => r.sender === "staff"),
    system: by((r) => r.sender === "system"),
    automation: by((r) => r.sender === "automation"),
    failed: by((r) => r.status === "failed"),
    perDay: Object.entries(
      rows.reduce<Record<string, number>>((acc, r) => {
        if (r.direction === "in") acc[r.created_at.slice(0, 10)] = (acc[r.created_at.slice(0, 10)] ?? 0) + 1;
        return acc;
      }, {}),
    ).sort(),
  };
}
