import { timingSafeEqual } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { whatsappTeamAlert, whatsappToNumber } from "@/features/alerts/whatsapp";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Advance reminders (Vercel Cron at 9 AM, 1 PM and 6 PM IST: ?h=9|13|18).
 * Open advances whose "remind on" date has come get one WhatsApp a day (team + customer) until the sale bill is made.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret ?? ""}`;
  if (!secret || given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const hour = Number(new URL(request.url).searchParams.get("h"));
  if (![9, 13, 18].includes(hour)) return NextResponse.json({ error: "bad hour" }, { status: 400 });
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("bill_advances")
    .select("id, advance_number, customer_name, customer_phone, amount, note, remind_on")
    .eq("status", "open")
    .eq("remind_hour", hour)
    .lte("remind_on", today)
    .or(`last_reminded_on.is.null,last_reminded_on.lt.${today}`)
    .limit(50);
  if (error) return NextResponse.json({ error: "query failed" }, { status: 500 });
  const rows = (data ?? []) as { id: string; advance_number: string; customer_name: string; customer_phone: string | null; amount: number; note: string | null }[];
  const rs = (p: number) => `₹${(p / 100).toLocaleString("en-IN")}`;
  for (const a of rows) {
    await whatsappTeamAlert(`⏰ Advance reminder ${a.advance_number}\n${a.customer_name}${a.customer_phone ? ` · ${a.customer_phone}` : ""}\nAdvance paid: ${rs(a.amount)}\nFor: ${a.note ?? "-"}\nMake the sale bill when the product is ready.`);
    if (a.customer_phone) await whatsappToNumber(a.customer_phone, `Hi ${a.customer_name}, this is KING DAY. Reminder about your advance ${a.advance_number} (${rs(a.amount)}) for: ${a.note ?? "your product"}. Please contact us to complete your purchase. Thank you!`);
    await admin.from("bill_advances").update({ last_reminded_on: today }).eq("id", a.id);
  }
  return NextResponse.json({ reminded: rows.length });
}
