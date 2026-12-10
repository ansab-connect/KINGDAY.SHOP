import "server-only";
import { getPartyTxns } from "@/features/banks/queries";
import { createClient } from "@/lib/supabase/server";

/**
 * Party accounts: every customer and supplier the shop deals with, from the bills already kept.
 *   Customers: sale / service bills (estimation) + issued GST sales bills.
 *   Suppliers: GST + estimation + earlier purchase bills.
 * Balance = billed − paid (GST sales bills carry no payment, so they count as billed only).
 * Cancelled bills never count.
 */
export type PartyKind = "customer" | "supplier";
export type PartyEntry = { id: string; href: string; date: string; ref: string; type: string; amount: number; paid: number };
export type Party = {
  key: string;
  kind: PartyKind;
  name: string;
  code: string;
  phone: string;
  gstin: string;
  billed: number;
  paid: number;
  balance: number;
  count: number;
  last: string;
  entries: PartyEntry[];
};

const digits10 = (s: string | null | undefined) => {
  const d = (s ?? "").replace(/\D/g, "");
  return d.length >= 10 ? d.slice(-10) : "";
};
const nameKey = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function upsert(map: Map<string, Party>, key: string, kind: PartyKind, base: Partial<Party>, e: PartyEntry) {
  let p = map.get(key);
  if (!p) {
    p = { key, kind, name: "", code: "", phone: "", gstin: "", billed: 0, paid: 0, balance: 0, count: 0, last: "", entries: [] };
    map.set(key, p);
  }
  for (const f of ["name", "code", "phone", "gstin"] as const) if (!p[f] && base[f]) p[f] = base[f]!;
  p.billed += e.amount;
  p.paid += e.paid;
  p.balance = p.billed - p.paid;
  p.count += 1;
  if (e.date > p.last) p.last = e.date;
  p.entries.push(e);
}

export async function getParties(): Promise<Party[]> {
  const supabase = await createClient();
  const [bills, gst, purchases, suppliers, moneys] = await Promise.all([
    supabase.from("bills").select("id, bill_number, kind, customer_id, customer_code, customer_name, customer_phone, grand_total, amount_paid, created_at").eq("status", "active").order("created_at", { ascending: false }).limit(5000),
    supabase.from("gst_invoices").select("id, invoice_number, invoice_date, buyer, grand_total").eq("status", "issued").order("invoice_date", { ascending: false }).limit(5000),
    supabase.from("purchase_bills").select("id, bill_number, supplier_bill_no, purchase_type, status, supplier_id, supplier_name, supplier_gstin, bill_date, total_paise, paid_paise").neq("status", "cancelled").order("bill_date", { ascending: false }).limit(5000),
    supabase.from("suppliers").select("id, name, phone, gstin").limit(2000),
    getPartyTxns(),
  ]);
  const map = new Map<string, Party>();

  // Customers: link a phone / name to one party so estimation and GST bills sit together.
  const byPhone = new Map<string, string>();
  type B = { id: string; bill_number: string; kind: string; customer_id: string | null; customer_code: string | null; customer_name: string; customer_phone: string | null; grand_total: number; amount_paid: number; created_at: string };
  for (const b of (bills.data ?? []) as B[]) {
    const ph = digits10(b.customer_phone);
    const key = "c:" + (b.customer_id ?? (ph ? `p${ph}` : `n${nameKey(b.customer_name)}`));
    if (ph) byPhone.set(ph, key);
    upsert(map, key, "customer", { name: b.customer_name, code: b.customer_code ?? "", phone: b.customer_phone ?? "" }, {
      id: b.id, href: `/admin/billing/${b.id}`, date: b.created_at.slice(0, 10), ref: b.bill_number, type: b.kind === "service" ? "Service bill" : "Sale bill", amount: b.grand_total, paid: b.amount_paid,
    });
  }
  type G = { id: string; invoice_number: string; invoice_date: string | null; buyer: { name?: string; phone?: string; gstin?: string } | null; grand_total: number };
  for (const g of (gst.data ?? []) as G[]) {
    const ph = digits10(g.buyer?.phone);
    const key = (ph && byPhone.get(ph)) || "c:" + (ph ? `p${ph}` : `n${nameKey(g.buyer?.name)}`);
    upsert(map, key, "customer", { name: g.buyer?.name ?? "", phone: g.buyer?.phone ?? "", gstin: g.buyer?.gstin ?? "" }, {
      id: g.id, href: `/admin/accounts/gst-invoices/${g.id}`, date: g.invoice_date ?? "", ref: g.invoice_number, type: "GST sale", amount: g.grand_total, paid: 0,
    });
  }

  // Suppliers.
  const sup = new Map(((suppliers.data ?? []) as { id: string; name: string; phone: string | null; gstin: string | null }[]).map((s) => [s.id, s]));
  type P = { id: string; bill_number: string; supplier_bill_no: string | null; purchase_type: string | null; supplier_id: string | null; supplier_name: string; supplier_gstin: string | null; bill_date: string; total_paise: number; paid_paise: number };
  for (const p of (purchases.data ?? []) as P[]) {
    const s = p.supplier_id ? sup.get(p.supplier_id) : undefined;
    const key = "s:" + (p.supplier_id ?? (p.supplier_gstin ? `g${p.supplier_gstin}` : `n${nameKey(p.supplier_name)}`));
    upsert(map, key, "supplier", { name: s?.name ?? p.supplier_name, phone: s?.phone ?? "", gstin: s?.gstin ?? p.supplier_gstin ?? "" }, {
      id: p.id, href: `/admin/purchases/${p.id}`, date: p.bill_date, ref: p.supplier_bill_no || p.bill_number, type: p.purchase_type === "gst" ? "GST purchase" : p.purchase_type === "estimate" ? "Estimation purchase" : "Purchase", amount: p.total_paise, paid: Math.min(p.paid_paise ?? 0, p.total_paise),
    });
  }
  // Money received / paid outside a bill (Party Accounts → Receive / Pay), split parts grouped.
  const groups = new Map<string, typeof moneys>();
  for (const t of moneys) {
    const g = t.group_id ?? t.id;
    groups.set(g, [...(groups.get(g) ?? []), t]);
  }
  for (const [g, parts] of groups) {
    const t = parts[0];
    if (!t.party_key) continue;
    const p = map.get(t.party_key);
    const amount = parts.reduce((s, x) => s + x.amount, 0);
    const how = parts.map((x) => `${(x.method ?? "").toUpperCase()} ₹${(x.amount / 100).toLocaleString("en-IN")}`).join(" + ");
    const e: PartyEntry = { id: g, href: `/admin/accounts/banks/${t.account_id}`, date: t.txn_date, ref: how, type: t.kind === "party_in" ? "Received" : "Paid", amount: 0, paid: amount };
    if (p) {
      p.paid += amount;
      p.balance = p.billed - p.paid;
      p.entries.push(e);
    } else {
      upsert(map, t.party_key, t.party_kind === "supplier" ? "supplier" : "customer", { name: t.party_name ?? "" }, e);
      map.get(t.party_key)!.count -= 1;
    }
  }

  // Suppliers saved but not billed yet still appear (balance 0).
  for (const s of sup.values()) {
    const key = "s:" + s.id;
    if (!map.has(key)) map.set(key, { key, kind: "supplier", name: s.name, code: "", phone: s.phone ?? "", gstin: s.gstin ?? "", billed: 0, paid: 0, balance: 0, count: 0, last: "", entries: [] });
  }
  return [...map.values()].sort((a, b) => b.balance - a.balance || b.last.localeCompare(a.last));
}
