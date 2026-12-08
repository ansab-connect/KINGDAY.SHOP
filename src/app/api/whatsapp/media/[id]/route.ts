import { NextResponse } from "next/server";
import { can, getCurrentUser } from "@/features/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { downloadMedia } from "@/lib/whatsapp-cloud";

/**
 * A photo or voice note from a WhatsApp chat, for staff to see / hear in the Inbox.
 * Fetched from Meta on demand (nothing is copied into our storage; Meta keeps media about
 * 30 days). Customer photos and voice notes, and voice notes staff sent from the Inbox.
 * Staff with WhatsApp view only.
 */
const LIMIT = { image: 4_000_000, audio: 4_000_000 } as const; // Vercel responses max out near 4.5 MB

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Bad id", { status: 400 });
  const me = await getCurrentUser();
  if (!me) return new NextResponse("Sign in", { status: 401 });
  if (!can(me, "whatsapp", "view")) return new NextResponse("Not allowed", { status: 403 });
  const admin = createAdminClient();
  const { data: m } = await admin.from("wa_messages").select("media_id, kind, meta").eq("id", id).maybeSingle();
  const row = m as { media_id: string | null; kind: string; meta: Record<string, unknown> | null } | null;
  const type = row?.kind === "audio" ? "audio" : row && ["image", "sticker"].includes(row.kind) ? "image" : null;
  const mediaId = row?.media_id ?? (typeof row?.meta?.media_id === "string" ? row.meta.media_id : null);
  if (!type || !mediaId) return new NextResponse("No media", { status: 404 });

  const file = await downloadMedia(mediaId, LIMIT[type]);
  if (!file || !file.mimeType.startsWith(`${type}/`)) return new NextResponse("No longer available on WhatsApp", { status: 404 });
  const buf = Buffer.from(file.data, "base64");
  const headers: Record<string, string> = {
    "content-type": file.mimeType,
    "cache-control": "private, max-age=86400",
    "x-content-type-options": "nosniff",
    "accept-ranges": "bytes",
  };

  // Safari (iPhone) only plays audio when byte ranges are supported.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const size = buf.length;
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end) return new NextResponse(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    return new NextResponse(buf.subarray(start, end + 1), { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  return new NextResponse(buf, { headers: { ...headers, "content-length": String(buf.length) } });
}
