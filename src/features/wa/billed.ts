import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

/** What a phone number has actually been billed for: shop bills, website orders and WhatsApp UPI orders. */
export type Billed = { products: string[]; total: number; last: string };

/** Last 10 digits: matches +91 98468 58479, 919846858479 and 9846858479. */
export const phoneKey = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "").slice(-10);

export async function billedByPhone(admin: SupabaseClient): Promise<Map<string, Billed>> {
  const [bills, orders, wa] = await Promise.all([
    admin.from("bills").select("customer_phone, grand_total, created_at, bill_items(description, quantity)").eq("status", "active").not("customer_phone", "is", null).order("created_at", { ascending: false }).limit(20000),
    admin.from("orders").select("customer_phone, grand_total, placed_at, status, order_items(product_name, quantity)").not("status", "in", "(cancelled,returned,refunded)").order("placed_at", { ascending: false }).limit(20000),
    admin.from("wa_orders").select("phone, total, created_at, product_name, quantity").eq("status", "paid").limit(20000),
  ]);
  const map = new Map<string, Billed>();
  const add = (phone: string | null, items: { name: string; qty: number }[], total: number, at: string) => {
    const k = phoneKey(phone);
    if (k.length < 10) return;
    const b = map.get(k) ?? { products: [], total: 0, last: "" };
    for (const i of items) b.products.push(i.qty > 1 ? `${i.name} ×${i.qty}` : i.name);
    b.total += total;
    if (at > b.last) b.last = at;
    map.set(k, b);
  };
  type BillRow = { customer_phone: string | null; grand_total: number; created_at: string; bill_items: { description: string; quantity: number }[] | null };
  for (const r of (bills.data ?? []) as BillRow[]) add(r.customer_phone, (r.bill_items ?? []).map((i) => ({ name: i.description, qty: i.quantity })), r.grand_total, r.created_at);
  type OrderRow = { customer_phone: string; grand_total: number; placed_at: string; order_items: { product_name: string; quantity: number }[] | null };
  for (const r of (orders.data ?? []) as OrderRow[]) add(r.customer_phone, (r.order_items ?? []).map((i) => ({ name: i.product_name, qty: i.quantity })), r.grand_total, r.placed_at);
  type WaRow = { phone: string; total: number; created_at: string; product_name: string; quantity: number };
  for (const r of (wa.data ?? []) as WaRow[]) add(r.phone, [{ name: r.product_name, qty: r.quantity }], r.total, r.created_at);
  return map;
}

export type CustomerOverview = {
  customers: number;
  billedCustomers: number;
  billedTotal: number;
  waOrdersPaid: number;
  last30: number;
  topInterest: { name: string; n: number }[];
  topBilled: { name: string; n: number }[];
};

/** One small report for the CRM page: who wrote, who bought, what they want, what they bought. */
export async function customerOverview(admin: SupabaseClient, productName: (id: string) => string | undefined): Promise<CustomerOverview> {
  const [{ data }, billed, { count: waPaid }] = await Promise.all([
    admin.from("wa_contacts").select("wa_id, interests, first_contact_at").limit(20000),
    billedByPhone(admin),
    admin.from("wa_orders").select("id", { count: "exact", head: true }).eq("status", "paid"),
  ]);
  const rows = (data ?? []) as { wa_id: string; interests: Record<string, { name?: string }> | null; first_contact_at: string }[];
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const interest = new Map<string, number>();
  const bought = new Map<string, number>();
  let billedCustomers = 0;
  let billedTotal = 0;
  for (const r of rows) {
    for (const [id, v] of Object.entries(r.interests ?? {})) {
      const n = productName(id) ?? v.name ?? "";
      if (n) interest.set(n, (interest.get(n) ?? 0) + 1);
    }
    const b = billed.get(phoneKey(r.wa_id));
    if (b) {
      billedCustomers++;
      billedTotal += b.total;
      for (const p of new Set(b.products.map((x) => x.replace(/ ×\d+$/, "")))) bought.set(p, (bought.get(p) ?? 0) + 1);
    }
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => ({ name, n }));
  return {
    customers: rows.length,
    billedCustomers,
    billedTotal,
    waOrdersPaid: waPaid ?? 0,
    last30: rows.filter((r) => r.first_contact_at >= since).length,
    topInterest: top(interest),
    topBilled: top(bought),
  };
}
