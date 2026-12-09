import "server-only";
import { z } from "zod";
import { can, getCurrentUser } from "@/features/auth/session";
import { computeInvoice, GST_RATES, GSTIN_RE, isIntraState, toShipTo, type GstCharge, type GstLineInput } from "@/features/billing/gst-invoice";
import { placeOfSupply, type GstDetails } from "@/features/orders/gst";
import { createClient } from "@/lib/supabase/server";

export type Buyer = { name: string; phone: string; email: string; gstin: string; address: string; state: string };
export type GstInvoiceRow = {
  id: string; order_id: string; status: "draft" | "issued" | "cancelled"; invoice_number: string | null; invoice_date: string | null;
  tax_type: "intra" | "inter"; place_of_supply: string | null; prices_include_gst: boolean; seller: Record<string, string> | null;
  buyer: Buyer; ship_to: Record<string, string | null> | null; lines: (GstLineInput & { taxable: number; cgst: number; sgst: number; igst: number; total: number; gross: number })[];
  charges: GstCharge[]; taxable_total: number; cgst_total: number; sgst_total: number; igst_total: number; charges_total: number; grand_total: number;
  notes: string | null; created_at: string; issued_at: string | null; cancelled_at: string | null; cancel_reason: string | null;
};
export const GST_INVOICE_COLS =
  "id, order_id, status, invoice_number, invoice_date, tax_type, place_of_supply, prices_include_gst, seller, buyer, ship_to, lines, charges, taxable_total, cgst_total, sgst_total, igst_total, charges_total, grand_total, notes, created_at, issued_at, cancelled_at, cancel_reason";

/** Accounts or order editors may prepare / issue GST invoices (the database checks the same). */
export async function canManageGst() {
  const me = await getCurrentUser();
  return Boolean(me && (can(me, "accounts", "edit") || can(me, "orders", "edit")));
}

type Addr = Record<string, string | null | undefined>;
const cleanHsn = (h: string) => { const d = String(h).replace(/\D/g, ""); return d.length >= 4 && d.length <= 8 ? d : ""; };
const cleanRate = (r: number) => ((GST_RATES as readonly number[]).includes(r) ? r : 18);
export const addressText = (a: Addr | null | undefined) =>
  a ? [a.line1, a.line2, a.landmark ? `Near ${a.landmark}` : null, [a.city, a.state].filter(Boolean).join(", ") + (a.postal_code ? ` – ${a.postal_code}` : "")].filter((x) => x && String(x).trim()).join("\n") : "";

/** Every GST invoice of an order (newest first). `null` = the table isn't there yet (migration 0056 not applied). */
export async function getOrderGstInvoices(orderId: string): Promise<GstInvoiceRow[] | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("gst_invoices").select(GST_INVOICE_COLS).eq("order_id", orderId).order("created_at", { ascending: false });
  if (error) return null;
  return (data ?? []) as unknown as GstInvoiceRow[];
}

/** First draft for an order: buyer from the account's BILLING details (never the delivery address). */
export async function draftFromOrder(orderId: string, sellerState: string) {
  const supabase = await createClient();
  const { data: o } = await supabase
    .from("orders")
    .select("id, user_id, customer_name, customer_phone, customer_email, shipping_address, subtotal, discount_total, shipping_total, gst_details, order_items(id, product_name, variant_name, unit_price, quantity, line_total, gst_rate, hsn_code)")
    .eq("id", orderId)
    .maybeSingle();
  if (!o) return null;
  const order = o as unknown as {
    id: string; user_id: string | null; customer_name: string; customer_phone: string; customer_email: string | null; shipping_address: Addr;
    subtotal: number; discount_total: number; shipping_total: number; gst_details: GstDetails | null;
    order_items: { id: string; product_name: string; variant_name: string | null; unit_price: number; quantity: number; line_total: number; gst_rate: number | null; hsn_code: string | null }[];
  };
  // Billing snapshot on the order (0056), else the account's billing address now, else the account holder.
  const [{ data: snap }, { data: prof }] = await Promise.all([
    supabase.from("orders").select("billing_address").eq("id", orderId).maybeSingle(),
    order.user_id ? supabase.from("profiles").select("full_name, phone, billing_address").eq("id", order.user_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const profile = prof as { full_name: string | null; phone: string | null; billing_address: Addr | null } | null;
  const bill = ((snap as { billing_address?: Addr | null } | null)?.billing_address ?? profile?.billing_address ?? null) as Addr | null;
  const buyer: Buyer = {
    name: String(bill?.name || bill?.company || profile?.full_name || order.customer_name || "Customer").slice(0, 120),
    phone: String(bill?.phone || profile?.phone || order.customer_phone || ""),
    email: String(bill?.email || order.customer_email || ""),
    gstin: String(bill?.gstin || order.gst_details?.buyer_gstin || ""),
    address: addressText(bill),
    state: String(bill?.state || ""),
  };
  const shipState = order.shipping_address?.state ?? null;
  // Spread the order discount over the lines (as on the customer's bill).
  let left = order.discount_total;
  const lines: GstLineInput[] = order.order_items.map((i, n) => {
    const last = n === order.order_items.length - 1;
    const share = last ? left : order.subtotal ? Math.round((order.discount_total * i.line_total) / order.subtotal) : 0;
    left -= share;
    const own = order.gst_details?.items?.[i.id];
    const lineDiscount = Math.max(0, i.unit_price * i.quantity - i.line_total);
    return {
      name: `${i.product_name}${i.variant_name ? ` – ${i.variant_name}` : ""}`,
      // Clean values from the order so the first draft never fails validation (the red "Make GST bill" error).
      hsn: cleanHsn(own?.hsn || i.hsn_code || ""),
      qty: i.quantity,
      unit_price: i.unit_price,
      discount: share + lineDiscount,
      rate: cleanRate(typeof own?.rate === "number" ? own.rate : i.gst_rate == null ? 18 : Number(i.gst_rate)),
    };
  });
  const charges: GstCharge[] = order.shipping_total ? [{ label: "Delivery charges (no GST)", amount: order.shipping_total }] : [];
  return {
    buyer,
    ship_to: toShipTo(order.shipping_address),
    lines,
    charges,
    tax_type: (isIntraState(sellerState, shipState) ? "intra" : "inter") as "intra" | "inter",
    place_of_supply: placeOfSupply(shipState),
    prices_include_gst: true,
  };
}

const paise = z.coerce.number().int().min(0).max(1_000_000_000);
export const draftSchema = z.object({
  invoice_date: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).default(""),
  tax_type: z.enum(["intra", "inter"]),
  place_of_supply: z.string().trim().max(60).default(""),
  prices_include_gst: z.boolean(),
  buyer: z.object({
    name: z.string().trim().min(2, "Enter the buyer's name.").max(120),
    phone: z.string().trim().max(30).default(""),
    email: z.string().trim().max(254).default(""),
    gstin: z.union([z.literal(""), z.string().trim().toUpperCase().regex(GSTIN_RE, "Buyer GSTIN should be 15 letters/numbers.")]).default(""),
    address: z.string().trim().max(500).default(""),
    state: z.string().trim().max(60).default(""),
  }),
  lines: z
    .array(
      z.object({
        name: z.string().trim().min(1, "Each line needs a product name.").max(200),
        hsn: z.union([z.literal(""), z.string().trim().regex(/^[0-9]{4,8}$/, "HSN must be 4–8 digits.")]).default(""),
        qty: z.coerce.number().positive("Quantity must be more than 0.").max(100000),
        unit_price: paise,
        discount: paise.default(0),
        rate: z.coerce.number().refine((r) => (GST_RATES as readonly number[]).includes(r), "Choose a GST rate."),
      }),
    )
    .min(1, "Add at least one product line.")
    .max(100),
  charges: z.array(z.object({ label: z.string().trim().min(1).max(80), amount: paise })).max(20).default([]),
  notes: z.string().trim().max(500).default(""),
  /** Ship-to = the customer's delivery address (from the order; editable). Empty = same as billing. */
  ship_to: z
    .object({
      full_name: z.string().trim().max(120).default(""),
      phone: z.string().trim().max(30).default(""),
      line1: z.string().trim().max(300).default(""),
      line2: z.string().trim().max(300).default(""),
      landmark: z.string().trim().max(120).default(""),
      city: z.string().trim().max(80).default(""),
      state: z.string().trim().max(60).default(""),
      postal_code: z.string().trim().max(12).default(""),
    })
    .optional(),
});
export type DraftInput = z.input<typeof draftSchema>;

/** Validated draft → the row values (totals always recomputed on the server). */
export function draftRow(input: unknown) {
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the invoice." } as const;
  const d = parsed.data;
  const r = computeInvoice(d.lines, d.charges, d.tax_type === "intra", d.prices_include_gst);
  return {
    row: {
      invoice_date: d.invoice_date || null,
      tax_type: d.tax_type,
      place_of_supply: d.place_of_supply || null,
      prices_include_gst: d.prices_include_gst,
      buyer: d.buyer,
      lines: r.lines,
      charges: r.charges,
      ...r.totals,
      notes: d.notes || null,
      ...(d.ship_to ? { ship_to: Object.values(d.ship_to).some(Boolean) ? d.ship_to : null } : {}),
    },
  } as const;
}

/** An item bought on a GST purchase bill, offered as a line on a GST sale bill. */
export type GstPurchasePick = { key: string; name: string; hsn: string; rate: number; price: number };

/** Items from GST purchase bills (one per product / description, A–Z). */
export async function getGstPurchasePicks(): Promise<GstPurchasePick[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("purchase_bill_items")
    .select("description, hsn, gst_rate, variant_id, variant:product_variants(price, name, product:products(name)), bill:purchase_bills!inner(purchase_type, status)")
    .eq("bill.purchase_type", "gst")
    .neq("bill.status", "cancelled")
    .limit(1000);
  if (error) return [];
  const seen = new Set<string>();
  const out: GstPurchasePick[] = [];
  for (const r of (data ?? []) as unknown as { description: string; hsn: string | null; gst_rate: number | null; variant_id: string | null; variant: { price: number; name: string | null; product: { name: string } | null } | null }[]) {
    const name = r.variant?.product ? `${r.variant.product.name}${r.variant.name && r.variant.name !== "Default" ? ` – ${r.variant.name}` : ""}` : r.description;
    const key = r.variant_id ?? name.toLowerCase();
    if (!name || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, name, hsn: cleanHsn(r.hsn ?? ""), rate: cleanRate(Number(r.gst_rate ?? 18)), price: r.variant?.price ?? 0 });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
