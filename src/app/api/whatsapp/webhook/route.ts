import { timingSafeEqual } from "node:crypto";
import { after, type NextRequest, NextResponse } from "next/server";
import { runJobs } from "@/features/wa/jobs";
import { loadSettings, log, queueJob, touchContact } from "@/features/wa/store";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseWebhook, verifySignature } from "@/lib/whatsapp-cloud";

/**
 * WhatsApp Cloud API webhook (Meta → KING DAY).
 * GET  = Meta's one-time verification (hub.verify_token must match WHATSAPP_VERIFY_TOKEN).
 * POST = incoming messages + delivery statuses. The signature (WHATSAPP_APP_SECRET) is checked,
 * messages are stored (duplicates ignored), and the AI reply runs AFTER the 200 response, so
 * Meta never waits and the storefront is never involved.
 */
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN ?? "";
  const given = p.get("hub.verify_token") ?? "";
  const ok = p.get("hub.mode") === "subscribe" && token.length > 0 && given.length === token.length && timingSafeEqual(Buffer.from(given), Buffer.from(token));
  return ok ? new NextResponse(p.get("hub.challenge") ?? "", { status: 200, headers: { "content-type": "text/plain" } }) : new NextResponse("Forbidden", { status: 403 });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (raw.length > 1_000_000) return new NextResponse("Too large", { status: 413 });
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"))) return new NextResponse("Bad signature", { status: 401 });
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new NextResponse("Bad JSON", { status: 400 });
  }
  const { messages, statuses } = parseWebhook(payload);
  if (!messages.length && !statuses.length) return NextResponse.json({ ok: true });

  const admin = createAdminClient();
  const toReply = new Set<string>();
  let flushReports = false;
  try {
    const settings = messages.length ? await loadSettings(admin) : null;
    for (const m of messages) {
      const contact = await touchContact(admin, m);
      if (!contact) continue;
      const kind = ["text", "image", "audio", "video", "document", "location", "interactive"].includes(m.type) ? m.type : m.type === "button" ? "interactive" : m.type === "sticker" ? "image" : "other";
      const body = m.location ? `📍 ${m.location.name ?? ""} ${m.location.address ?? ""} (${m.location.latitude}, ${m.location.longitude})`.trim() : m.text;
      const { error } = await admin.from("wa_messages").insert({
        contact_id: contact.id,
        direction: "in",
        sender: "customer",
        kind: m.type === "sticker" ? "other" : kind,
        body,
        media_id: m.mediaId,
        wa_message_id: m.id,
        status: "received",
        meta: { mime: m.mimeType, context: m.contextId, at: m.timestamp },
        created_at: new Date(m.timestamp).toISOString(),
      });
      if (error) continue; // duplicate delivery from Meta: already stored
      if (m.location && !contact.location) await admin.from("wa_contacts").update({ location: `${m.location.latitude.toFixed(4)}, ${m.location.longitude.toFixed(4)}` }).eq("id", contact.id);
      // The main business number talking to the AI number is internal, never answered by the AI.
      // Its message opens the 24 h window, so reports held back for the window go out now.
      if (settings?.main_number.number && m.waId === settings.main_number.number) {
        const { count } = await admin
          .from("wa_jobs")
          .update({ status: "pending", run_at: new Date().toISOString(), last_error: null }, { count: "exact" })
          .eq("kind", "lead_report")
          .eq("status", "done")
          .like("last_error", "report not sent: Main number%")
          .gte("created_at", new Date(Date.now() - 3 * 86_400_000).toISOString());
        if (count) flushReports = true;
        continue;
      }
      toReply.add(contact.id);
    }
    for (const s of statuses) {
      if (!["sent", "delivered", "read", "failed"].includes(s.status)) continue;
      await admin.from("wa_messages").update({ status: s.status, ...(s.error ? { error: s.error } : {}) }).eq("wa_message_id", s.id).neq("status", "read");
    }
    for (const id of toReply) {
      // A few seconds' wait so several quick messages get one combined answer.
      await queueJob(admin, { kind: "reply", contactId: id, dedupeKey: `reply:${id}`, runAt: new Date(Date.now() + 1200) });
    }
  } catch (e) {
    await log(admin, "error", "webhook", e instanceof Error ? e.message : "webhook failed");
  }

  if (toReply.size || flushReports) {
    after(async () => {
      await new Promise((r) => setTimeout(r, 1400));
      await runJobs(createAdminClient(), 10, 50_000).catch(() => undefined);
    });
  }
  return NextResponse.json({ ok: true });
}
