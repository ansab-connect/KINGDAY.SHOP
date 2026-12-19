"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { can, getCurrentUser, hasRole } from "@/features/auth/session";
import { formatMobile, mobileLoginEmail, normalizeMobile } from "@/features/customer/mobile";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const paise = z.number().int().min(0).max(10_000_000);

const METHOD = z.enum(["cash", "upi", "card", "bank_transfer", "other"]);

const billSchema = z.object({
  kind: z.enum(["sale", "service"]),
  customer_id: z.uuid().nullable(),
  customer_name: z.string().trim().min(1, "Enter the customer's name.").max(120),
  customer_phone: z
    .string()
    .trim()
    .max(20)
    .refine((v) => !v || /^\+?[0-9 ]{7,20}$/.test(v), "Enter a valid phone number."),
  customer_address: z.string().trim().max(500),
  vehicle: z.string().trim().max(200),
  note: z.string().trim().max(1000),
  /** Bill date (yyyy-mm-dd); empty = today. Up to 90 days back. */
  bill_date: z.union([z.literal(""), z.iso.date()]).optional(),
  /** Open advances of this customer to use on this sale bill. */
  advance_ids: z.array(z.uuid()).max(10).optional(),
  /** Edit: this older bill is cancelled (stock back) and replaced by the new one. */
  replaces: z.uuid().optional(),
  discount: paise,
  /** Split payment: e.g. ₹500 cash + ₹1,000 UPI. */
  payments: z.array(z.object({ method: METHOD, amount: paise, reference: z.string().trim().max(80), account_id: z.union([z.literal(""), z.uuid()]).optional() })).max(6),
  items: z
    .array(
      z.object({
        variant_id: z.uuid().nullable(),
        description: z.string().trim().max(200),
        quantity: z.number().int().min(1, "Quantity must be at least 1.").max(999),
        unit_price: paise,
        /** Typed on the sale bill: how long and what is covered, e.g. "6 months – battery". Blank = no warranty on the bill. */
        warranty: z.string().trim().max(120).default(""),
      }),
    )
    .min(1, "Add at least one item.")
    .max(60),
});

export type BillInput = z.input<typeof billSchema>;
export type CreateBillResult = { ok: true; id: string; number: string } | { ok: false; error: string };

function mayBill(user: Awaited<ReturnType<typeof getCurrentUser>>, kind: "sale" | "service") {
  if (!user || !hasRole(user, "staff")) return false;
  return kind === "sale"
    ? can(user, "orders", "create") || can(user, "orders", "edit")
    : can(user, "billing", "create") || can(user, "service", "edit");
}

/** Creates a Sale or Service bill. Totals and stock are handled by the database. */
export async function createBillAction(input: BillInput): Promise<CreateBillResult> {
  const me = await getCurrentUser();
  const parsed = billSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the bill." };
  const p = parsed.data;
  if (!mayBill(me, p.kind)) return { ok: false, error: "You don't have permission to make this bill." };
  if (p.items.some((i) => !i.variant_id && !i.description)) return { ok: false, error: "Describe each item." };
  if (p.kind === "service" && p.items.some((i) => i.variant_id)) return { ok: false, error: "Products can only go on a sale bill." };

  const supabase = await createClient();
  let replaced = "";
  if (p.replaces) {
    const { data: old } = await supabase.from("bills").select("bill_number, kind").eq("id", p.replaces).maybeSingle();
    if (!old) return { ok: false, error: "The bill being edited wasn't found." };
    replaced = (old as { bill_number: string }).bill_number;
    const { error: cErr } = await supabase.rpc("cancel_bill", { p_id: p.replaces, p_reason: "Edited – replaced by a new bill" });
    if (cErr) return { ok: false, error: "Couldn't replace the old bill." };
  }
  const { replaces: _r, ...body } = p;
  void _r;
  const { data, error } = await supabase.rpc("create_bill_on", { p: body });
  if (error) {
    const m = error.message;
    const pre = replaced ? `${replaced} was cancelled, but the new bill didn't save: ` : "";
    return {
      ok: false,
      error: pre + (/not authorized/i.test(m)
        ? "You don't have permission to make this bill."
        : /bill date/i.test(m)
          ? "Bill date can be today or up to 90 days back."
          : /advance/i.test(m)
            ? m.includes("more than") ? "The advance is more than the bill total." : "That advance was already used. Reload the page."
        : /not enough stock/i.test(m)
          ? m.replace(/^.*?not enough stock/i, "Not enough stock").replace(/: (\d+) available/, " — only $1 available.")
          : /discount/i.test(m)
            ? "The discount is larger than the total."
            : /amount paid/i.test(m)
              ? "Amount paid is more than the total."
              : /how the customer paid/i.test(m)
                ? "Choose how the customer paid."
                : /unknown customer/i.test(m)
                  ? "That customer ID wasn't found."
                  : "Couldn't save the bill. Please try again."),
    };
  }
  if (replaced && p.replaces) {
    await createAdminClient().from("bills").update({ cancel_reason: `Edited – replaced by ${(data as { number: string }).number}` }).eq("id", p.replaces);
  }
  const r = data as { id: string; number: string };
  // Sale bills: the warranty picked on the bill is the only one printed; none picked = no warranty (lines in saved order).
  if (p.kind === "sale") {
    const admin = createAdminClient();
    const { data: rows } = await admin.from("bill_items").select("id").eq("bill_id", r.id).order("position");
    await Promise.all(((rows ?? []) as { id: string }[]).map((row, n) => admin.from("bill_items").update({ warranty: p.items[n]?.warranty || null }).eq("id", row.id)));
  }
  return { ok: true, id: r.id, number: r.number };
}

const advanceSchema = z.object({
  customer_id: z.uuid("Choose the customer first."),
  note: z.string().trim().max(500),
  payments: billSchema.shape.payments,
  /** Reminder (0071): date + hour (9 / 13 / 18 IST). Blank = no reminder. */
  remind_on: z.union([z.literal(""), z.iso.date()]).optional(),
  remind_hour: z.union([z.literal(9), z.literal(13), z.literal(18)]).optional(),
});

/** Advance for a future sale: money in now, sale bill later. */
export async function createAdvanceAction(input: z.input<typeof advanceSchema>): Promise<CreateBillResult> {
  const me = await getCurrentUser();
  if (!mayBill(me, "sale")) return { ok: false, error: "You don't have permission to take an advance." };
  const parsed = advanceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the advance." };
  const supabase = await createClient();
  const { remind_on, remind_hour, ...advance } = parsed.data;
  const { data, error } = await supabase.rpc("create_advance", { p: advance });
  if (error) {
    const m = error.message;
    return { ok: false, error: /amount/i.test(m) ? "Enter the advance amount." : /how the customer paid/i.test(m) ? "Choose how the customer paid." : /unknown customer/i.test(m) ? "That customer ID wasn't found." : "Couldn't save the advance. Please try again." };
  }
  const r = data as { id: string; number: string };
  if (remind_on) await createAdminClient().from("bill_advances").update({ remind_on, remind_hour: remind_hour ?? 9 }).eq("id", r.id);
  return { ok: true, id: r.id, number: r.number };
}

export type OpenAdvance = { id: string; advance_number: string; amount: number; note: string | null; created_at: string };

/** Open advances of one customer, offered on their next sale bill. */
export async function openAdvancesAction(customerId: string): Promise<OpenAdvance[]> {
  const me = await getCurrentUser();
  if (!mayBill(me, "sale") || !/^[0-9a-f-]{36}$/i.test(customerId)) return [];
  const supabase = await createClient();
  const { data } = await supabase.from("bill_advances").select("id, advance_number, amount, note, created_at").eq("customer_id", customerId).eq("status", "open").order("created_at");
  return (data ?? []) as OpenAdvance[];
}

export async function cancelAdvanceAction(id: string, reason: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getCurrentUser();
  if (!me || !hasRole(me, "staff")) return { ok: false, error: "Please sign in again." };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Invalid advance." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_advance", { p_id: id, p_reason: reason.slice(0, 300) });
  if (error) return { ok: false, error: /not authorized/i.test(error.message) ? "You don't have permission to cancel this advance." : "Couldn't cancel the advance." };
  return { ok: true };
}

/** Delete a bill completely: cancel it first (sale stock goes back), then remove it and its lines. */
export async function deleteBillAction(id: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getCurrentUser();
  if (!me || !hasRole(me, "staff")) return { ok: false, error: "Please sign in again." };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Invalid bill." };
  const supabase = await createClient();
  const { data: b } = await supabase.from("bills").select("kind").eq("id", id).maybeSingle();
  if (!b) return { ok: false, error: "Bill not found." };
  const kind = (b as { kind: "sale" | "service" }).kind;
  const may = kind === "sale" ? can(me, "orders", "delete") || can(me, "orders", "edit") : can(me, "billing", "delete") || can(me, "billing", "edit") || can(me, "service", "edit");
  if (!may) return { ok: false, error: "You don't have permission to delete this bill." };
  const { error: cErr } = await supabase.rpc("cancel_bill", { p_id: id, p_reason: "Deleted" });
  if (cErr) return { ok: false, error: "Couldn't delete the bill." };
  const { error } = await createAdminClient().from("bills").delete().eq("id", id);
  if (error) return { ok: false, error: "The bill was cancelled but couldn't be removed." };
  return { ok: true };
}

export async function cancelBillAction(id: string, reason: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getCurrentUser();
  if (!me || !hasRole(me, "staff")) return { ok: false, error: "Please sign in again." };
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Invalid bill." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_bill", { p_id: id, p_reason: reason.slice(0, 300) });
  if (error) return { ok: false, error: /not authorized/i.test(error.message) ? "You don't have permission to cancel this bill." : "Couldn't cancel the bill." };
  return { ok: true };
}

export type BillProductHit = { variantId: string; name: string; sku: string; price: number; available: number; image: string | null };

/** Product search for the sale bill (name or SKU). */
export async function searchBillProductsAction(q: string): Promise<BillProductHit[]> {
  const me = await getCurrentUser();
  if (!mayBill(me, "sale")) return [];
  const term = q.replace(/[%_,()]/g, " ").trim().slice(0, 60);
  if (term.length < 2) return [];
  const supabase = await createClient();
  const [byName, bySku] = await Promise.all([
    supabase
      .from("product_variants")
      .select("id, sku, name, price, is_active, inventory(on_hand, reserved), product:products!inner(name, status)")
      .ilike("product.name", `%${term}%`)
      .eq("is_active", true)
      .neq("product.status", "archived")
      .limit(20),
    supabase
      .from("product_variants")
      .select("id, sku, name, price, is_active, inventory(on_hand, reserved), product:products!inner(name, status)")
      .ilike("sku", `%${term}%`)
      .eq("is_active", true)
      .limit(10),
  ]);
  type Raw = { id: string; sku: string; name: string; price: number; inventory: { on_hand: number; reserved: number } | null; product: { name: string; status: string } };
  const seen = new Set<string>();
  return ([...(byName.data ?? []), ...(bySku.data ?? [])] as unknown as Raw[])
    .filter((v) => !seen.has(v.id) && seen.add(v.id))
    .slice(0, 20)
    .map((v) => ({
      variantId: v.id,
      name: v.name && v.name !== "Default" ? `${v.product.name} (${v.name})` : v.product.name,
      sku: v.sku,
      price: v.price,
      available: Math.max(0, (v.inventory?.on_hand ?? 0) - (v.inventory?.reserved ?? 0)),
      image: null,
    }));
}


/** addresses: known addresses for this customer, most useful first (last bill, then saved ones). */
export type BillCustomerHit = { id: string; code: string; name: string; phone: string; addresses: string[] };

type AddressRow = { user_id: string; line1: string; line2: string | null; landmark: string | null; city: string; state: string; postal_code: string };
const addressText = (a: AddressRow) =>
  [a.line1, a.line2, a.landmark ? `Near ${a.landmark}` : null, `${a.city}, ${a.state} ${a.postal_code}`].filter(Boolean).join(", ");

/**
 * Parses what was typed.
 * - "KD-CUS-3210" / "KD-CUS-3210-2" / "KD-CUS-000012" = that Customer ID.
 * - 4 digits = a Customer ID (last 4 of the mobile, with any -2, -3…) or a mobile ending in them.
 * - Other short numbers (1–6 digits) = an old running-number ID, or the end of a mobile.
 * - 7+ digits = mobile number. Letters = part of the name.
 */
type CustomerQuery =
  | { code: string; codePrefix?: string; mobileEnd?: string }
  | { mobile: string }
  | { name: string };
function parseCustomerQuery(q: string): CustomerQuery | null {
  const t = q.replace(/\s/g, "").toUpperCase();
  const full = t.match(/^KD-?CUS-?(\d{4})(?:-(\d{1,3}))?$/) ?? t.match(/^(?:KD-?)?(?:CUS-?)?(\d{4})-(\d{1,3})$/);
  if (full) return { code: `KD-CUS-${full[1]}${full[2] ? `-${full[2]}` : ""}` };
  const id = t.match(/^(KD-?|CUS-?|KD-?CUS-?)?(\d{1,6})$/);
  if (id) {
    if (id[2].length === 4) return { code: `KD-CUS-${id[2]}`, codePrefix: `KD-CUS-${id[2]}-`, mobileEnd: id[1] ? undefined : id[2] };
    return { code: `KD-CUS-${id[2].padStart(6, "0")}`, mobileEnd: !id[1] && id[2].length >= 3 ? id[2] : undefined };
  }
  const digits = t.replace(/^\+/, "");
  if (/^\d{7,15}$/.test(digits)) return { mobile: digits.length > 10 ? digits.slice(-10) : digits };
  const name = q.trim().replace(/[^\p{L}\p{M} .'-]/gu, "").replace(/\s+/g, " ");
  if (name.length >= 2) return { name };
  return null;
}

/** Addresses used on this customer's earlier bills (newest first), then their saved account addresses. */
async function knownAddresses(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[]): Promise<Map<string, string[]>> {
  const [{ data: bills }, { data: addrs }] = await Promise.all([
    supabase.from("bills").select("customer_id, customer_address").in("customer_id", ids).not("customer_address", "is", null).order("created_at", { ascending: false }).limit(50),
    supabase
      .from("addresses")
      .select("user_id, line1, line2, landmark, city, state, postal_code")
      .in("user_id", ids)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);
  const out = new Map<string, string[]>();
  const add = (id: string, text: string | null) => {
    const t = text?.trim();
    if (!t) return;
    const list = out.get(id) ?? [];
    if (!list.some((x) => x.toLowerCase() === t.toLowerCase()) && list.length < 5) out.set(id, [...list, t]);
  };
  for (const b of (bills ?? []) as { customer_id: string; customer_address: string | null }[]) add(b.customer_id, b.customer_address);
  for (const a of (addrs ?? []) as AddressRow[]) add(a.user_id, addressText(a));
  return out;
}

/**
 * Find customers by Customer ID, mobile number or name, with the addresses we know.
 * Empty search = the most recent customers, so staff can pick a regular at once.
 */
export async function searchBillCustomersAction(q: string): Promise<BillCustomerHit[]> {
  const me = await getCurrentUser();
  if (!mayBill(me, "sale") && !mayBill(me, "service")) return [];
  const term = q.slice(0, 40).trim();
  const parsed = term ? parseCustomerQuery(term) : null;
  if (term && !parsed) return [];
  const supabase = await createClient();
  let query = supabase.from("profiles").select("id, full_name, phone, customer_code").not("customer_code", "is", null);
  if (!parsed) {
    query = query.order("updated_at", { ascending: false });
  } else if ("name" in parsed) {
    query = query.ilike("full_name", `%${parsed.name}%`).order("full_name");
  } else if ("code" in parsed) {
    const ors = [`customer_code.eq.${parsed.code}`];
    if (parsed.codePrefix) ors.push(`customer_code.like.${parsed.codePrefix}*`);
    if (parsed.mobileEnd) ors.push(`mobile_e164.like.*${parsed.mobileEnd}`);
    query = query.or(ors.join(",")).order("customer_code");
  } else {
    // Full 10-digit mobile = exact match; fewer digits = numbers that end with them.
    query = parsed.mobile.length === 10 ? query.eq("mobile_e164", `+91${parsed.mobile}`) : query.like("mobile_e164", `%${parsed.mobile}`);
  }
  const { data } = await query.limit(parsed ? 10 : 8);
  type P = { id: string; full_name: string | null; phone: string | null; customer_code: string };
  const exact = parsed && "code" in parsed ? parsed.code : null;
  const people = ((data ?? []) as P[]).sort((a, b) => Number(b.customer_code === exact) - Number(a.customer_code === exact));
  if (!people.length) return [];
  const known = await knownAddresses(supabase, people.map((p) => p.id));
  return people.map((p) => ({ id: p.id, code: p.customer_code, name: p.full_name ?? "", phone: p.phone ?? "", addresses: known.get(p.id) ?? [] }));
}

/** The Customer ID a new customer with this mobile will get (KD-CUS-<last 4 digits>, or -2, -3… if taken). */
export async function customerCodePreviewAction(mobile: string): Promise<string | null> {
  const me = await getCurrentUser();
  if (!mayBill(me, "sale") && !mayBill(me, "service")) return null;
  if (!normalizeMobile(mobile)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("customer_code_preview", { p_mobile: mobile });
  return (data as string | null) ?? null;
}

/** The Customer ID a new customer will get next (e.g. KD-CUS-000012). */
export async function nextCustomerCodeAction(): Promise<string | null> {
  const me = await getCurrentUser();
  if (!mayBill(me, "sale") && !mayBill(me, "service")) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("next_customer_code");
  return (data as string | null) ?? null;
}

const newCustomerSchema = z.object({
  name: z.string().trim().min(2, "Enter the customer's name.").max(120),
  mobile: z.string().trim().max(20),
  /** Optional: just the town is fine. It goes on the bill and comes back next time. */
  address: z.string().trim().max(500),
});

/**
 * Creates a customer account from the billing counter (one account per mobile, like
 * registering on the website). If the mobile already has an account, that customer is
 * returned instead. The customer can set a password later.
 */
export async function createBillCustomerAction(input: {
  name: string;
  mobile: string;
  address: string;
}): Promise<{ ok: true; customer: BillCustomerHit; existed: boolean } | { ok: false; error: string }> {
  const me = await getCurrentUser();
  if (!mayBill(me, "sale") && !mayBill(me, "service")) return { ok: false, error: "You don't have permission to add customers." };
  const parsed = newCustomerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the details." };
  const mobile = normalizeMobile(parsed.data.mobile);
  if (!mobile) return { ok: false, error: "Enter a valid mobile number for the new customer." };
  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return { ok: false, error: "Adding customers isn't available right now." };
  }

  const typed = parsed.data.address;
  const found = async (): Promise<BillCustomerHit | null> => {
    const { data } = await admin.from("profiles").select("id, full_name, phone, customer_code").eq("mobile_e164", mobile).maybeSingle();
    const p = data as { id: string; full_name: string | null; phone: string | null; customer_code: string | null } | null;
    if (!p?.customer_code) return null;
    const known = (await knownAddresses(admin as unknown as Awaited<ReturnType<typeof createClient>>, [p.id])).get(p.id) ?? [];
    // The address typed now comes first, so it's the one on this bill.
    const addresses = typed ? [typed, ...known.filter((a) => a.toLowerCase() !== typed.toLowerCase())] : known;
    return { id: p.id, code: p.customer_code, name: p.full_name ?? "", phone: p.phone ?? "", addresses };
  };
  const existing = await found();
  if (existing) return { ok: true, customer: existing, existed: true };

  const { data: created, error } = await admin.auth.admin.createUser({
    email: mobileLoginEmail(mobile),
    password: `${randomUUID()}Aa1!`,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.name, created_by: "billing" },
  });
  if (error || !created.user) {
    const again = await found();
    return again ? { ok: true, customer: again, existed: true } : { ok: false, error: "Couldn't add the customer. Please try again." };
  }
  await admin.from("profiles").update({ full_name: parsed.data.name, phone: formatMobile(mobile) }).eq("id", created.user.id);
  const made = await found();
  if (!made) return { ok: false, error: "Customer added, but the ID couldn't be read. Search again." };
  return { ok: true, customer: { ...made, name: parsed.data.name }, existed: false };
}
