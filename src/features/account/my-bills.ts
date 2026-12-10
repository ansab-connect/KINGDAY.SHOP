import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Bill, BillRow } from "@/features/billing/bills";

/** Last 10 digits, so "+91 98468 58479" and "9846858479" match. */
const key10 = (p: string | null | undefined) => (p ?? "").replace(/\D/g, "").slice(-10);

const LIST = "id, bill_number, kind, status, customer_code, customer_name, customer_phone, grand_total, amount_paid, payment_method, payment_status, created_at, customer_id";

/**
 * Counter bills (shop bills) of this customer: linked to their account, or billed to their mobile
 * number before the account was linked. GST invoices are never shown here.
 */
export async function getMyBills(userId: string): Promise<BillRow[]> {
  const admin = createAdminClient();
  const { data: prof } = await admin.from("profiles").select("mobile_e164, phone").eq("id", userId).maybeSingle();
  const mine = key10((prof as { mobile_e164: string | null; phone: string | null } | null)?.mobile_e164 ?? (prof as { phone: string | null } | null)?.phone);
  const [linked, byPhone] = await Promise.all([
    admin.from("bills").select(LIST).eq("customer_id", userId).eq("status", "active").order("created_at", { ascending: false }).limit(200),
    mine.length === 10
      ? admin.from("bills").select(LIST).is("customer_id", null).eq("status", "active").ilike("customer_phone", `%${mine.slice(-4)}`).order("created_at", { ascending: false }).limit(200)
      : Promise.resolve({ data: [] }),
  ]);
  const rows = [...((linked.data ?? []) as BillRow[]), ...((byPhone.data ?? []) as BillRow[]).filter((b) => key10(b.customer_phone) === mine)];
  return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** One bill, only if it belongs to this customer. */
export async function getMyBill(userId: string, id: string): Promise<Bill | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const mine = await getMyBills(userId);
  if (!mine.some((b) => b.id === id)) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("bills")
    .select("*, items:bill_items(id, position, sku, description, quantity, unit_price, line_total, warranty, cycle_size), payments:bill_payments(method, amount, reference, position)")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const b = data as Bill;
  return { ...b, items: [...b.items].sort((x, y) => x.position - y.position), payments: [...(b.payments ?? [])].sort((x, y) => x.position - y.position) };
}
