"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/features/auth/session";
import { ADDRESS_EDITABLE } from "@/features/orders/types";
import { createAdminClient } from "@/lib/supabase/admin";


const schema = z.object({
  orderId: z.uuid(),
  full_name: z.string().trim().min(2, "Enter the name.").max(120),
  phone: z.string().trim().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number."),
  line1: z.string().trim().min(3, "Enter the address.").max(300),
  line2: z.string().trim().max(300).default(""),
  landmark: z.string().trim().max(120).default(""),
  city: z.string().trim().min(2, "Enter the city.").max(80),
  state: z.string().trim().min(2, "Enter the state.").max(60),
  postal_code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit PIN code."),
});

export async function changeOrderAddressAction(input: z.input<typeof schema>): Promise<{ ok: boolean; message: string }> {
  const p = schema.safeParse(input);
  if (!p.success) return { ok: false, message: p.error.issues[0]?.message ?? "Please check the address." };
  const me = await getCurrentUser();
  if (!me) return { ok: false, message: "Please sign in again." };
  const db = createAdminClient();
  const { data: o } = await db.from("orders").select("id, user_id, status, shipping_address").eq("id", p.data.orderId).maybeSingle();
  const order = o as { id: string; user_id: string | null; status: string; shipping_address: Record<string, unknown> | null } | null;
  if (!order || order.user_id !== me.id) return { ok: false, message: "Order not found." };
  if (!ADDRESS_EDITABLE.includes(order.status)) return { ok: false, message: "This order is already shipped. Please call us to change the address." };
  const { orderId, ...addr } = p.data;
  const { error } = await db
    .from("orders")
    .update({ shipping_address: { ...(order.shipping_address ?? {}), ...addr, line2: addr.line2 || null, landmark: addr.landmark || null } })
    .eq("id", orderId)
    .in("status", ADDRESS_EDITABLE);
  if (error) return { ok: false, message: "Couldn't change the address. Please try again." };
  await db.from("order_status_history").insert({ order_id: orderId, from_status: order.status, to_status: order.status, note: "Customer changed the delivery address", changed_by: me.id });
  refresh();
  return { ok: true, message: "Delivery address changed." };
}
