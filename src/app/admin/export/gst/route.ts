import { NextResponse } from "next/server";
import { assertCan } from "@/features/auth/session";
import { getGstBills, gstCsv } from "@/features/orders/gst-returns";

/** GSTR-1 sections (b2b, b2cl, b2cs, hsn, docs), GSTR-3B summary and the bill register, as CSV for one month. */
export async function GET(req: Request) {
  try {
    await assertCan("accounts", "view");
  } catch {
    return new NextResponse("Not allowed", { status: 403 });
  }
  const url = new URL(req.url);
  const month = url.searchParams.get("month") ?? "";
  const kind = url.searchParams.get("kind") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return new NextResponse("Choose a month", { status: 400 });
  const body = gstCsv(kind, await getGstBills(month));
  if (body == null) return new NextResponse("Unknown file", { status: 404 });
  return new NextResponse(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="gst-${kind}-${month}.csv"`, "cache-control": "no-store" } });
}
