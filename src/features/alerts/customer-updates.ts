import "server-only";
import { after } from "next/server";
import { whatsappToNumber } from "@/features/alerts/whatsapp";
import { createAdminClient } from "@/lib/supabase/admin";

/** Customer WhatsApp updates for orders and service (after the response; never blocks the admin). */
const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? "https://kingday.in";

const ORDER_TEXT: Record<string, string> = {
  confirmed: "is confirmed ✅",
  processing: "is being packed 📦",
  packed: "is packed 📦",
  shipped: "is shipped 🚚",
  out_for_delivery: "is out for delivery 🛵",
  delivered: "is delivered ✅ Thank you for shopping with KING DAY!",
  cancelled: "is cancelled",
};

export function queueOrderUpdate(orderId: string, status: string) {
  const what = ORDER_TEXT[status];
  if (!what) return;
  after(async () => {
    const admin = createAdminClient();
    const { data } = await admin.from("orders").select("order_number, customer_name, customer_phone, shipments(carrier, tracking_number, tracking_url)").eq("id", orderId).maybeSingle();
    const o = data as { order_number: string; customer_name: string; customer_phone: string | null; shipments: { carrier: string | null; tracking_number: string | null; tracking_url: string | null }[] } | null;
    if (!o?.customer_phone) return;
    const s = o.shipments?.at(-1);
    const track = status === "shipped" && s?.tracking_number ? `\n${s.carrier ?? "Courier"} tracking: ${s.tracking_number}${s.tracking_url ? `\n${s.tracking_url}` : ""}` : "";
    await whatsappToNumber(o.customer_phone, `Hi ${o.customer_name}, your KING DAY order ${o.order_number} ${what}${track}\nView: ${site()}/account/orders`);
  });
}

const SERVICE_TEXT: Record<string, string> = {
  assigned: "has a technician assigned 👨‍🔧",
  accepted: "is accepted by our technician 👨‍🔧",
  on_the_way: "— our technician is on the way 🛵",
  inspection_completed: "inspection is completed",
  started: "— service has started 🔧",
  awaiting_parts: "is waiting for spare parts",
  completed: "— service is completed ✅",
  ready_for_delivery: "is ready for delivery ✅",
  cancelled: "is cancelled",
};

export function queueServiceUpdate(bookingId: string, status: string) {
  const what = SERVICE_TEXT[status];
  if (!what) return;
  after(async () => {
    const { data } = await createAdminClient().from("service_bookings").select("booking_code, customer_name, mobile").eq("id", bookingId).maybeSingle();
    const b = data as { booking_code: string; customer_name: string; mobile: string | null } | null;
    if (!b?.mobile) return;
    await whatsappToNumber(b.mobile, `Hi ${b.customer_name}, your BEST FIT service ${b.booking_code} ${what}\nView: ${site()}/account/service`);
  });
}
