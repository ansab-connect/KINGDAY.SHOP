import "server-only";
import { processReply, sendLeadReport } from "@/features/wa/agent";
import { sendAutomation } from "@/features/wa/automations";
import { inServiceWindow, log, saveOutgoing, type Admin, type Contact } from "@/features/wa/store";
import { sendText } from "@/lib/whatsapp-cloud";

/** Free-text broadcast: only inside the 24-hour window and only to opted-in customers. */
async function sendBroadcastText(admin: Admin, contactId: string, text: string): Promise<string> {
  const { data } = await admin.from("wa_contacts").select("*").eq("id", contactId).maybeSingle();
  const c = data as Contact | null;
  if (!c || !c.opted_in) return "skip: opted out";
  if (!inServiceWindow(c)) return "skip: 24h window closed";
  const body = text.replace(/\{name\}/g, c.name ?? c.profile_name ?? "").slice(0, 4096);
  const r = await sendText(c.wa_id, body);
  await saveOutgoing(admin, c.id, { sender: "automation", body, waMessageId: r.ok ? r.id : null, status: r.ok ? "sent" : "failed", error: r.ok ? null : r.error, meta: { rule: "broadcast" } });
  return r.ok ? "broadcast sent" : `broadcast failed: ${r.error}`;
}

type Job = { id: string; kind: string; contact_id: string | null; payload: Record<string, unknown>; attempts: number };

/** Runs due background jobs (claimed atomically, so two workers never run the same job). */
export async function runJobs(admin: Admin, limit = 10, deadlineMs = 50_000): Promise<{ done: number; failed: number }> {
  const started = Date.now();
  let done = 0;
  let failed = 0;
  while (Date.now() - started < deadlineMs) {
    const { data, error } = await admin.rpc("wa_claim_jobs", { p_limit: Math.min(limit, 10) });
    if (error) {
      await log(admin, "error", "jobs", `Claim failed: ${error.message}`);
      break;
    }
    const jobs = (data ?? []) as Job[];
    if (!jobs.length) break;
    for (const job of jobs) {
      try {
        let result = "ok";
        if (job.kind === "reply" && job.contact_id) result = await processReply(admin, job.contact_id, job.attempts);
        else if (job.kind === "lead_report" && job.contact_id) result = await sendLeadReport(admin, job.contact_id, job.payload);
        else if (job.kind === "campaign" && job.contact_id && typeof job.payload.text === "string") result = await sendBroadcastText(admin, job.contact_id, job.payload.text);
        else if ((job.kind === "automation" || job.kind === "campaign" || job.kind === "follow_up") && job.contact_id) result = await sendAutomation(admin, job.contact_id, job.payload);
        await admin.from("wa_jobs").update({ status: "done", last_error: result.slice(0, 500), dedupe_key: job.kind === "reply" ? null : undefined }).eq("id", job.id);
        done++;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "failed";
        const retry = job.attempts < 3;
        await admin
          .from("wa_jobs")
          .update({ status: retry ? "pending" : "failed", ...(retry || job.kind !== "reply" ? {} : { dedupe_key: null }), last_error: msg.slice(0, 500), run_at: new Date(Date.now() + job.attempts * 5 * 60_000).toISOString() })
          .eq("id", job.id);
        await log(admin, retry ? "warn" : "error", "jobs", `${job.kind} job failed: ${msg}`, { job: job.id });
        failed++;
      }
      if (Date.now() - started > deadlineMs) break;
    }
    if (done + failed >= limit) break;
  }
  return { done, failed };
}
