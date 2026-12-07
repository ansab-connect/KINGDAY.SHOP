import { timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { scanAutomations } from "@/features/wa/automations";
import { runJobs } from "@/features/wa/jobs";
import { loadSettings, queueJob } from "@/features/wa/store";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Background worker for the AI WhatsApp system: answers anything missed, scans automations,
 * sends due jobs, cleans old logs. Call every 10–15 minutes with
 * `Authorization: Bearer <CRON_SECRET>` (Supabase pg_cron + pg_net, Cloudflare Cron Trigger,
 * or the daily Vercel cron). Free on all three.
 */
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret ?? ""}`;
  if (!secret || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const admin = createAdminClient();
  // Safety net: customers who wrote in the last 2 h and may not have been answered.
  const { data: recent } = await admin.from("wa_contacts").select("id").eq("ai_mode", "ai").gt("last_inbound_at", new Date(Date.now() - 2 * 3600_000).toISOString()).limit(50);
  for (const c of (recent ?? []) as { id: string }[]) await queueJob(admin, { kind: "reply", contactId: c.id, dedupeKey: `reply:${c.id}` });
  const automations = await scanAutomations(admin).catch(() => ({}));
  const jobs = await runJobs(admin, 40, 45_000);
  const settings = await loadSettings(admin);
  const { data: cleaned } = await admin.rpc("ai_cleanup", { p_message_days: settings.storage.message_days });
  return NextResponse.json({ automations, ...jobs, cleaned: cleaned ?? 0 });
}

export const POST = GET;
