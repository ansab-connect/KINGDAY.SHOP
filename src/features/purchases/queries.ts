import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { VariantOption } from "./shared";

export type PurchaseBillRow = {
  id: string;
  bill_number: string;
  supplier_name: string;
  supplier_bill_no: string | null;
  bill_date: string;
  total_paise: number;
  paid_paise: number;
  tax_paise: number;
  item_count: number;
  purchase_type?: "standard" | "gst" | "estimate";
  status?: string;
};

export async function listPurchaseBills(opts: { q?: string; month?: string } = {}): Promise<PurchaseBillRow[]> {
  const supabase = await createClient();
  const run = (cols: string) => {
    let query = supabase
    .from("purchase_bills")
    .select(`${cols}, purchase_bill_items(count)`)
    .order("bill_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(300);
  if (opts.month && /^\d{4}-\d{2}$/.test(opts.month)) {
    const [y, m] = opts.month.split("-").map(Number);
    const end = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
    query = query.gte("bill_date", `${opts.month}-01`).lt("bill_date", end);
  }
  const q = opts.q?.replace(/[%_,()]/g, " ").trim();
  if (q) query = query.or(`supplier_name.ilike.%${q}%,supplier_bill_no.ilike.%${q}%,bill_number.ilike.%${q}%`);
    return query;
  };
  const cols = "id, bill_number, supplier_name, supplier_bill_no, bill_date, total_paise, paid_paise, tax_paise";
  let res = await run(`${cols}, purchase_type, status`);
  if (res.error) res = await run(cols); // before database update 0057
  const { data } = res;
  return ((data ?? []) as unknown as (Omit<PurchaseBillRow, "item_count"> & { purchase_bill_items: { count: number }[] })[]).map((b) => ({
    ...b,
    total_paise: Number(b.total_paise),
    paid_paise: Number(b.paid_paise),
    tax_paise: Number(b.tax_paise),
    item_count: b.purchase_bill_items?.[0]?.count ?? 0,
  }));
}

export async function getPurchaseBill(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const base = "id, description, quantity, unit_cost_paise, gst_rate, line_total_paise, position, variant_id, variant:product_variants(sku, product:products(id, name))";
  // New item columns (HSN, discount, CGST/SGST/IGST) exist after database update 0057.
  let res = await supabase.from("purchase_bills").select(`*, purchase_bill_items(${base}, hsn, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise)`).eq("id", id).maybeSingle();
  if (res.error) res = await supabase.from("purchase_bills").select(`*, purchase_bill_items(${base})`).eq("id", id).maybeSingle();
  const { data } = res;
  if (!data) return null;
  const imageUrl = data.image_path
    ? ((await supabase.storage.from("business-docs").createSignedUrl(data.image_path as string, 60 * 30)).data?.signedUrl ?? null)
    : null;
  return { ...data, imageUrl } as typeof data & { imageUrl: string | null };
}

/** Every active product variant, for picking which product a bill line stocks. */
export async function getVariantOptions(): Promise<VariantOption[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("product_variants")
    .select("id, sku, name, is_active, product:products!inner(name, status)")
    .neq("product.status", "archived")
    .order("sku")
    .limit(5000);
  return ((data ?? []) as unknown as { id: string; sku: string; name: string; is_active: boolean; product: { name: string; status: string } }[]).map((v) => ({
    id: v.id,
    sku: v.sku,
    product: v.product.name,
    hidden: v.product.status === "draft",
    label: v.name && v.name !== "Default" ? `${v.product.name} · ${v.name}` : v.product.name,
  }));
}

export async function getSuppliers(): Promise<{ id: string; name: string; gstin: string | null }[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("suppliers").select("id, name, gstin").eq("is_active", true).order("name").limit(500);
  return (data ?? []) as { id: string; name: string; gstin: string | null }[];
}

// ---------------------------------------------------------------- GST / estimation purchases (0057)
export type TypedPurchaseRow = PurchaseBillRow & { status: string; tax_type: string | null; cgst_paise: number; sgst_paise: number; igst_paise: number; subtotal_paise: number; itc_status: string };

/** GST or estimation purchases. null = database update 0057 not applied yet. */
export async function listTypedPurchases(kind: "gst" | "estimate", opts: { q?: string; month?: string; status?: string } = {}): Promise<TypedPurchaseRow[] | null> {
  const supabase = await createClient();
  let query = supabase
    .from("purchase_bills")
    .select("id, bill_number, supplier_name, supplier_bill_no, bill_date, total_paise, paid_paise, tax_paise, subtotal_paise, cgst_paise, sgst_paise, igst_paise, status, tax_type, itc_status, purchase_bill_items(count)")
    .eq("purchase_type", kind)
    .order("bill_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500);
  if (opts.status) query = query.eq("status", opts.status);
  if (opts.month && /^\d{4}-\d{2}$/.test(opts.month)) {
    const [y, m] = opts.month.split("-").map(Number);
    query = query.gte("bill_date", `${opts.month}-01`).lt("bill_date", new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10));
  }
  const q = opts.q?.replace(/[%_,()]/g, " ").trim();
  if (q) query = query.or(`supplier_name.ilike.%${q}%,supplier_bill_no.ilike.%${q}%,bill_number.ilike.%${q}%,supplier_gstin.ilike.%${q}%`);
  const { data, error } = await query;
  if (error) return null;
  const n = (v: unknown) => Number(v ?? 0);
  return ((data ?? []) as unknown as (TypedPurchaseRow & { purchase_bill_items: { count: number }[] })[]).map((b) => ({
    ...b,
    total_paise: n(b.total_paise), paid_paise: n(b.paid_paise), tax_paise: n(b.tax_paise), subtotal_paise: n(b.subtotal_paise),
    cgst_paise: n(b.cgst_paise), sgst_paise: n(b.sgst_paise), igst_paise: n(b.igst_paise),
    item_count: b.purchase_bill_items?.[0]?.count ?? 0,
  }));
}

export type RegisterLine = {
  bill_id: string; bill_number: string; invoice_no: string; supplier: string; supplier_gstin: string | null; date: string; tax_type: string | null; itc_status: string;
  product: string; product_id: string | null; variant_id: string | null; sku: string | null; hsn: string | null;
  qty: number; rate: number; discount: number; taxable: number; gst_rate: number; cgst: number; sgst: number; igst: number; gst: number; total: number; invoice_total: number;
};

/**
 * GST Purchase Register: one row per product line of RECEIVED GST purchase invoices only
 * (drafts, cancelled, estimation and earlier bills are never included). null = update 0057 missing.
 */
export async function getGstPurchaseRegister(f: { from?: string; to?: string; q?: string; supplier?: string; product?: string } = {}): Promise<RegisterLine[] | null> {
  const supabase = await createClient();
  let query = supabase
    .from("purchase_bills")
    .select("id, bill_number, supplier_bill_no, supplier_name, supplier_gstin, bill_date, tax_type, itc_status, total_paise, purchase_bill_items(description, hsn, quantity, unit_cost_paise, discount_paise, taxable_paise, gst_rate, cgst_paise, sgst_paise, igst_paise, total_paise, variant_id, position, variant:product_variants(sku, product:products(id, name)))")
    .eq("purchase_type", "gst")
    .eq("status", "received")
    .order("bill_date", { ascending: false })
    .limit(2000);
  if (f.from && /^\d{4}-\d{2}-\d{2}$/.test(f.from)) query = query.gte("bill_date", f.from);
  if (f.to && /^\d{4}-\d{2}-\d{2}$/.test(f.to)) query = query.lte("bill_date", f.to);
  const sup = f.supplier?.replace(/[%_,()]/g, " ").trim();
  if (sup) query = query.ilike("supplier_name", `%${sup}%`);
  const { data, error } = await query;
  if (error) return null;
  type Item = { description: string; hsn: string | null; quantity: number; unit_cost_paise: number; discount_paise: number; taxable_paise: number | null; gst_rate: number; cgst_paise: number; sgst_paise: number; igst_paise: number; total_paise: number | null; variant_id: string | null; position: number; variant: { sku: string; product: { id: string; name: string } | null } | null };
  type Bill = { id: string; bill_number: string; supplier_bill_no: string | null; supplier_name: string; supplier_gstin: string | null; bill_date: string; tax_type: string | null; itc_status: string; total_paise: number; purchase_bill_items: Item[] };
  const n = (v: unknown) => Number(v ?? 0);
  const out: RegisterLine[] = [];
  for (const b of (data ?? []) as unknown as Bill[]) {
    for (const i of [...b.purchase_bill_items].sort((x, y) => x.position - y.position)) {
      const taxable = i.taxable_paise != null ? n(i.taxable_paise) : n(i.quantity) * n(i.unit_cost_paise) - n(i.discount_paise);
      const gst = n(i.cgst_paise) + n(i.sgst_paise) + n(i.igst_paise);
      out.push({
        bill_id: b.id, bill_number: b.bill_number, invoice_no: b.supplier_bill_no ?? "", supplier: b.supplier_name, supplier_gstin: b.supplier_gstin, date: b.bill_date, tax_type: b.tax_type, itc_status: b.itc_status,
        product: i.variant?.product?.name ?? i.description, product_id: i.variant?.product?.id ?? null, variant_id: i.variant_id, sku: i.variant?.sku ?? null, hsn: i.hsn,
        qty: n(i.quantity), rate: n(i.unit_cost_paise), discount: n(i.discount_paise), taxable, gst_rate: n(i.gst_rate),
        cgst: n(i.cgst_paise), sgst: n(i.sgst_paise), igst: n(i.igst_paise), gst, total: i.total_paise != null ? n(i.total_paise) : taxable + gst, invoice_total: n(b.total_paise),
      });
    }
  }
  const q = f.q?.trim().toLowerCase();
  const p = f.product?.trim().toLowerCase();
  return out.filter((l) => (!q || `${l.invoice_no} ${l.bill_number} ${l.supplier} ${l.product} ${l.sku ?? ""} ${l.hsn ?? ""}`.toLowerCase().includes(q)) && (!p || `${l.product} ${l.sku ?? ""}`.toLowerCase().includes(p)));
}

/** Current stock and all-source purchase totals for the variants in the register. */
export async function getStockFor(variantIds: string[]): Promise<Map<string, { on_hand: number; purchased_all: number }>> {
  const map = new Map<string, { on_hand: number; purchased_all: number }>();
  const ids = [...new Set(variantIds)].slice(0, 500);
  if (!ids.length) return map;
  const supabase = await createClient();
  const [{ data: inv }, { data: mv }] = await Promise.all([
    supabase.from("inventory").select("variant_id, on_hand").in("variant_id", ids),
    supabase.from("stock_movements").select("variant_id, quantity").in("variant_id", ids).eq("type", "purchase").limit(20000),
  ]);
  for (const r of (inv ?? []) as { variant_id: string; on_hand: number }[]) map.set(r.variant_id, { on_hand: r.on_hand, purchased_all: 0 });
  for (const r of (mv ?? []) as { variant_id: string; quantity: number }[]) {
    const e = map.get(r.variant_id) ?? { on_hand: 0, purchased_all: 0 };
    e.purchased_all += r.quantity;
    map.set(r.variant_id, e);
  }
  return map;
}
