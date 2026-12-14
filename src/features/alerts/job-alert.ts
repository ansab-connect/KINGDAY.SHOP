import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { whatsappStaffAlert } from "@/features/alerts/whatsapp";

/** After a job is assigned: WhatsApp to the technician (runs after the response; never blocks). */
export function queueJobWhatsApp(bookingId: string, staffId: string) {
  after(async () => {
    const { data } = await createAdminClient()
      .from("service_bookings")
      .select("booking_code, customer_name, mobile, category_label, service_type_label, service_mode, address, preferred_date")
      .eq("id", bookingId)
      .maybeSingle();
    const b = data as { booking_code: string; customer_name: string; mobile: string; category_label: string | null; service_type_label: string | null; service_mode: string; address: string | null; preferred_date: string | null } | null;
    if (!b) return;
    const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://kingday.in";
    const text = [
      `🔧 New job assigned: ${b.booking_code}`,
      [b.category_label, b.service_type_label].filter(Boolean).join(" · "),
      b.service_mode === "centre" ? "At service centre" : `Home visit: ${b.address ?? ""}`,
      b.preferred_date ? `Date: ${b.preferred_date}` : "",
      `${b.customer_name} · ${b.mobile}`,
      `Open: ${site}/staff/jobs/${bookingId}`,
    ].filter(Boolean).join("\n");
    await whatsappStaffAlert(staffId, text);
  });
}
