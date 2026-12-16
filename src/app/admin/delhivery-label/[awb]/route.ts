import { NextResponse } from "next/server";
import { assertCan } from "@/features/auth/session";
import { delhiveryMissing, labelLink } from "@/features/shipping/delhivery";

/** Staff only: open Delhivery's shipping label (PDF) for an AWB. */
export async function GET(_req: Request, ctx: { params: Promise<{ awb: string }> }) {
  try {
    await assertCan("orders", "view");
  } catch {
    return new NextResponse("Not allowed.", { status: 403 });
  }
  const { awb } = await ctx.params;
  if (!/^[A-Za-z0-9]{6,30}$/.test(awb)) return new NextResponse("Invalid AWB.", { status: 400 });
  const missing = delhiveryMissing();
  if (missing) return new NextResponse(missing, { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const r = await labelLink(awb);
  if ("url" in r) return NextResponse.redirect(r.url);
  return new NextResponse(r.error, { status: 502, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
