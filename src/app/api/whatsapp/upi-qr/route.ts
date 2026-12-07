import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { upiLink } from "@/features/wa/orders";
import { loadSettings } from "@/features/wa/store";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * UPI QR (PNG) for one WhatsApp order, fetched by Meta when the AI sends it.
 * The order id is an unguessable UUID; only the shop's own UPI ID and the amount are encoded.
 */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("o") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Bad order", { status: 400 });
  const admin = createAdminClient();
  const [{ data: order }, s] = await Promise.all([
    admin.from("wa_orders").select("order_number, total, status").eq("id", id).maybeSingle(),
    loadSettings(admin),
  ]);
  if (!order || !s.orders.upi_id || order.status === "cancelled") return new NextResponse("Not found", { status: 404 });
  const link = upiLink({ upiId: s.orders.upi_id, payee: s.orders.payee_name || "KING DAY", amount: order.total, ref: order.order_number });
  const png = await QRCode.toBuffer(link, { type: "png", width: 720, margin: 3, errorCorrectionLevel: "M" });
  return new NextResponse(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "public, max-age=3600" } });
}
