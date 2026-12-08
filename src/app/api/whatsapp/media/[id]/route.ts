import { NextResponse } from "next/server";
import { can, getCurrentUser } from "@/features/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { downloadMedia } from "@/lib/whatsapp-cloud";

/**
 * A customer's photo from a WhatsApp chat, for staff to check by hand in the Inbox.
 * Fetched from Meta on demand (nothing is copied into our storage). Staff with WhatsApp view only.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Bad id", { status: 400 });
  const me = await getCurrentUser();
  if (!me) return new NextResponse("Sign in", { status: 401 });
  if (!can(me, "whatsapp", "view")) return new NextResponse("Not allowed", { status: 403 });
  const admin = createAdminClient();
  const { data: m } = await admin.from("wa_messages").select("media_id, kind").eq("id", id).maybeSingle();
  const row = m as { media_id: string | null; kind: string } | null;
  if (!row?.media_id || !["image", "sticker"].includes(row.kind)) return new NextResponse("No photo", { status: 404 });
  const file = await downloadMedia(row.media_id, 8_000_000);
  if (!file || !file.mimeType.startsWith("image/")) return new NextResponse("Photo no longer available on WhatsApp", { status: 404 });
  return new NextResponse(Buffer.from(file.data, "base64"), {
    headers: { "content-type": file.mimeType, "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff" },
  });
}
