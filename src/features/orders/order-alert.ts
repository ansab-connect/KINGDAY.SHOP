import "server-only";
import { after } from "next/server";
import nodemailer from "nodemailer";
import { createAdminClient } from "@/lib/supabase/admin";
import { queuePushDispatch } from "@/features/push/send";
import { contactByWaId, inServiceWindow, loadSettings } from "@/features/wa/store";
import { sendText } from "@/lib/whatsapp-cloud";

/**
 * New-order email to the owner through Gmail SMTP (free, ~500 mails/day).
 * Env: GMAIL_USER, GMAIL_APP_PASSWORD (Google "App password"), ORDER_ALERT_TO (optional, default GMAIL_USER).
 * Sent after the response (after()), so checkout never waits or fails because of email.
 */
/**
 * WhatsApp alert to the owner's own number through CallMeBot (free, personal use).
 * Env: CALLMEBOT_PHONE (e.g. 919876543210), CALLMEBOT_APIKEY (sent by CallMeBot on WhatsApp).
 * Failures are logged only; never blocks or breaks an order.
 */
const waAlertOn = () => Boolean(process.env.CALLMEBOT_PHONE && process.env.CALLMEBOT_APIKEY);
async function sendWhatsAppAlert(text: string) {
  await sendOfficialWhatsApp(text);
  if (!waAlertOn()) return;
  const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(process.env.CALLMEBOT_PHONE!.replace(/\D/g, ""))}&text=${encodeURIComponent(text.slice(0, 1500))}&apikey=${encodeURIComponent(process.env.CALLMEBOT_APIKEY!)}`;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) console.error("whatsapp alert failed", r.status);
  } catch (e) {
    console.error("whatsapp alert failed", e);
  }
}

/**
 * Official WhatsApp Cloud API (already set up for the store): message to the KING DAY main number
 * (AI Management → Main Number Alerts). Free while the main number has messaged the store number in
 * the last 24 h (send it "hi" once a day); outside that window WhatsApp needs a paid template, so it is skipped.
 */
async function sendOfficialWhatsApp(text: string) {
  if (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) return;
  try {
    const admin = createAdminClient();
    const s = await loadSettings(admin);
    const to = s.main_number.number;
    if (!to) return;
    const main = await contactByWaId(admin, to);
    if (!main || !inServiceWindow(main)) {
      console.warn("order alert: main number has not messaged the store WhatsApp in 24 h; WhatsApp alert skipped");
      return;
    }
    const r = await sendText(to, text.slice(0, 4000));
    if (!r.ok) console.error("official whatsapp alert failed", r.error);
  } catch (e) {
    console.error("official whatsapp alert failed", e);
  }
}

const rs = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

type Row = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  payment_method: string;
  grand_total: number;
  cod_advance: number | null;
  shipping_address: { full_name?: string; line1?: string; line2?: string; city?: string; state?: string; postal_code?: string } | null;
  order_items: { product_name: string; variant_name: string | null; quantity: number; line_total: number }[];
};

export async function sendOrderAlert(orderId: string) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");

  const { data } = await createAdminClient()
    .from("orders")
    .select("id, order_number, customer_name, customer_phone, payment_method, grand_total, cod_advance, shipping_address, order_items(product_name, variant_name, quantity, line_total)")
    .eq("id", orderId)
    .single();
  const o = data as Row | null;
  if (!o) return;
  const adv = o.cod_advance ?? 0;
  const pay =
    o.payment_method === "razorpay"
      ? `PAID ONLINE ${rs(o.grand_total)}`
      : adv
        ? `COD · advance ${rs(adv)} paid · COLLECT ${rs(o.grand_total - adv)}`
        : `COD · COLLECT ${rs(o.grand_total)}`;
  const a = o.shipping_address ?? {};
  const items = o.order_items.map((i) => `• ${i.product_name}${i.variant_name && i.variant_name !== "Default" ? ` (${i.variant_name})` : ""} × ${i.quantity} = ${rs(i.line_total)}`).join("\n");
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://kingday.in";
  const text = [
    `New order ${o.order_number}`,
    pay,
    "",
    items,
    `Total: ${rs(o.grand_total)}`,
    "",
    `${a.full_name ?? o.customer_name} · ${o.customer_phone}`,
    [a.line1, a.line2, a.city, a.state, a.postal_code].filter(Boolean).join(", "),
    "",
    `Open: ${site}/admin/orders/${o.id}`,
  ].join("\n");
  await sendWhatsAppAlert(`🛒 ${text}`);
  if (!user || !pass) return;
  const t = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
  await t.sendMail({
    from: `KING DAY Orders <${user}>`,
    to: process.env.ORDER_ALERT_TO || user,
    subject: `🛒 ${o.order_number} · ${pay} · ${a.city ?? ""}`,
    text,
  });
}

/** Fire-and-forget: runs after the response; errors are logged, never shown to the customer. */
export function queueOrderAlert(orderId: string) {
  after(() => sendOrderAlert(orderId).catch((e) => console.error("order alert email failed", e)));
  // Phone notification too (owner devices that turned on notifications).
  queuePushDispatch();
}

/** New service booking email to the owner (same free Gmail SMTP as orders). */
export async function sendServiceAlert(code: string) {
  const user = process.env.GMAIL_USER;
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");

  const { data } = await createAdminClient()
    .from("service_bookings")
    .select("id, booking_code, customer_name, mobile, category_label, service_type_label, product_name, service_mode, address, pin_code, complaint")
    .eq("booking_code", code)
    .maybeSingle();
  const b = data as { id: string; booking_code: string; customer_name: string; mobile: string; category_label: string | null; service_type_label: string | null; product_name: string | null; service_mode: string; address: string | null; pin_code: string | null; complaint: string | null } | null;
  if (!b) return;
  const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://kingday.in";
  const text = [
    `New service booking ${b.booking_code}`,
    [b.category_label, b.product_name, b.service_type_label].filter(Boolean).join(" · "),
    b.service_mode === "centre" ? "At service centre" : `Home visit: ${[b.address, b.pin_code].filter(Boolean).join(", ")}`,
    "",
    `Problem: ${b.complaint || "(voice note)"}`,
    "",
    `${b.customer_name} · ${b.mobile}`,
    "",
    `Open: ${site}/admin/service/${b.id}`,
  ].join("\n");
  await sendWhatsAppAlert(`🔧 ${text}`);
  if (!user || !pass) return;
  const t = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
  await t.sendMail({ from: `KING DAY Service <${user}>`, to: process.env.ORDER_ALERT_TO || user, subject: `🔧 ${b.booking_code} · ${b.customer_name} · ${b.category_label ?? "Service"}`, text });
}

export function queueServiceAlert(code: string) {
  after(() => sendServiceAlert(code).catch((e) => console.error("service alert email failed", e)));
}
