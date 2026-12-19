import { NextResponse } from "next/server";
import { assertCan } from "@/features/auth/session";
import { shiprocketMissing, srLabel } from "@/features/shipping/shiprocket";
import { createClient } from "@/lib/supabase/server";

const text = (msg: string, status: number) => new NextResponse(msg, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** Staff only: open Shiprocket's shipping label (PDF) for one of our shipments. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    await assertCan("orders", "view");
  } catch {
    return text("Not allowed.", 403);
  }
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return text("Invalid shipment.", 400);
  const missing = shiprocketMissing();
  if (missing) return text(missing, 503);
  const { data } = await (await createClient()).from("shipments").select("courier_meta").eq("id", id).maybeSingle();
  const sid = Number(((data as { courier_meta?: { sr_shipment_id?: number } } | null)?.courier_meta ?? {}).sr_shipment_id);
  if (!sid) return text("No Shiprocket shipment saved for this order.", 404);
  const r = await srLabel(sid);
  return "url" in r ? NextResponse.redirect(r.url) : text(r.error, 502);
}
