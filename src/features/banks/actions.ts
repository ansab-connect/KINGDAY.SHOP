"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCan } from "@/features/auth/session";
import { dbMessage, fail, ok, type FormState } from "@/features/forms";
import { createClient } from "@/lib/supabase/server";

const rupeesToPaise = (v: FormDataEntryValue | null) => Math.round((Number(String(v ?? "").replace(/[^\d.]/g, "")) || 0) * 100);
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** Add or edit a cash / bank account. */
export async function saveMoneyAccountAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await assertCan("accounts", "edit");
  } catch {
    return fail("You don't have permission to manage banks.");
  }
  const parsed = z
    .object({
      id: z.union([z.literal(""), z.uuid()]),
      kind: z.enum(["cash", "bank"]),
      name: z.string().min(2, "Enter a name.").max(80),
      holder: z.string().max(80),
      bank_name: z.string().max(80),
      account_last4: z.union([z.literal(""), z.string().regex(/^\d{4}$/, "Last 4 digits only.")]),
      upi_id: z.string().max(80),
    })
    .safeParse({ id: str(fd, "id"), kind: str(fd, "kind") || "bank", name: str(fd, "name"), holder: str(fd, "holder"), bank_name: str(fd, "bank_name"), account_last4: str(fd, "account_last4"), upi_id: str(fd, "upi_id") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the details.");
  const v = parsed.data;
  const supabase = await createClient();
  const isDefault = fd.get("is_default") === "on";
  if (isDefault) await supabase.from("money_accounts").update({ is_default: false }).eq("is_default", true);
  const row = {
    kind: v.kind,
    name: v.name,
    holder: v.holder || null,
    bank_name: v.bank_name || null,
    account_last4: v.account_last4 || null,
    upi_id: v.upi_id || null,
    opening_paise: rupeesToPaise(fd.get("opening")) * (fd.get("opening_negative") === "on" ? -1 : 1),
    is_default: isDefault && v.kind === "bank",
    is_active: fd.get("is_active") !== "off",
  };
  const { error } = v.id ? await supabase.from("money_accounts").update(row).eq("id", v.id) : await supabase.from("money_accounts").insert(row);
  if (error) return fail(dbMessage(error, "Couldn't save the account."));
  revalidatePath("/admin/accounts/banks");
  return ok(v.id ? "Account saved." : "Account added.");
}

/**
 * Deposit (money in), withdraw (money out) or transfer between two accounts
 * (e.g. cash taken to the bank = transfer Cash → Bank).
 */
export async function moveMoneyAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await assertCan("accounts", "edit");
  } catch {
    return fail("You don't have permission to do that.");
  }
  const type = str(fd, "type");
  const account = str(fd, "account_id");
  const to = str(fd, "to_account_id");
  const amount = rupeesToPaise(fd.get("amount"));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(fd, "date")) ? str(fd, "date") : new Date().toISOString().slice(0, 10);
  const note = str(fd, "note").slice(0, 300) || null;
  if (!["deposit", "withdraw", "transfer"].includes(type)) return fail("Choose deposit, withdraw or transfer.");
  if (!/^[0-9a-f-]{36}$/i.test(account)) return fail("Choose the account.");
  if (amount <= 0) return fail("Enter the amount.");
  const supabase = await createClient();
  let rows;
  if (type === "transfer") {
    if (!/^[0-9a-f-]{36}$/i.test(to) || to === account) return fail("Choose a different account to move the money to.");
    const g = randomUUID();
    rows = [
      { account_id: account, txn_date: date, direction: "out", amount_paise: amount, kind: "transfer", group_id: g, note },
      { account_id: to, txn_date: date, direction: "in", amount_paise: amount, kind: "transfer", group_id: g, note },
    ];
  } else {
    rows = [{ account_id: account, txn_date: date, direction: type === "deposit" ? "in" : "out", amount_paise: amount, kind: type, note }];
  }
  const { error } = await supabase.from("money_txns").insert(rows);
  if (error) return fail(dbMessage(error, "Couldn't save."));
  revalidatePath("/admin/accounts/banks", "layout");
  return ok(type === "transfer" ? "Moved." : type === "deposit" ? "Deposit saved." : "Withdrawal saved.");
}

/**
 * Money received from a customer or paid to a supplier, outside a bill. Can be split:
 * e.g. ₹500 cash + ₹1,500 UPI into the owner's bank. Each part is one row (same group).
 */
export async function partyPaymentAction(_prev: FormState, fd: FormData): Promise<FormState> {
  try {
    await assertCan("accounts", "edit");
  } catch {
    return fail("You don't have permission to do that.");
  }
  const partyKey = str(fd, "party_key").slice(0, 200);
  const partyKind = str(fd, "party_kind") === "supplier" ? "supplier" : "customer";
  const partyName = str(fd, "party_name").slice(0, 120) || null;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(str(fd, "date")) ? str(fd, "date") : new Date().toISOString().slice(0, 10);
  const note = str(fd, "note").slice(0, 300) || null;
  const accounts = fd.getAll("account_id").map(String);
  const methods = fd.getAll("method").map(String);
  const amounts = fd.getAll("amount").map((a) => rupeesToPaise(a));
  const g = randomUUID();
  const rows = accounts
    .map((a, i) => ({ account_id: a, method: ["cash", "upi", "card", "bank_transfer", "cheque", "other"].includes(methods[i]) ? methods[i] : "other", amount_paise: amounts[i] ?? 0 }))
    .filter((r) => r.amount_paise > 0 && /^[0-9a-f-]{36}$/i.test(r.account_id))
    .map((r) => ({ ...r, txn_date: date, direction: partyKind === "customer" ? "in" : "out", kind: partyKind === "customer" ? "party_in" : "party_out", party_kind: partyKind, party_key: partyKey, party_name: partyName, group_id: g, note }));
  if (!partyKey) return fail("Party missing.");
  if (!rows.length) return fail("Enter at least one amount and account.");
  const supabase = await createClient();
  const { error } = await supabase.from("money_txns").insert(rows);
  if (error) return fail(dbMessage(error, "Couldn't save the payment."));
  revalidatePath("/admin/parties", "layout");
  revalidatePath("/admin/accounts/banks", "layout");
  const total = rows.reduce((s, r) => s + r.amount_paise, 0);
  return ok(`${partyKind === "customer" ? "Received" : "Paid"} ₹${(total / 100).toLocaleString("en-IN")}${rows.length > 1 ? ` (split in ${rows.length})` : ""}.`);
}

/** Cancel a hand-entered money row (and its other half / split parts). Bill and purchase rows follow their bill. */
export async function cancelMoneyTxnAction(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await assertCan("accounts", "edit");
  } catch {
    return { ok: false, error: "You don't have permission to do that." };
  }
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { ok: false, error: "Invalid entry." };
  const supabase = await createClient();
  const { data } = await supabase.from("money_txns").select("group_id, ref_type").eq("id", id).maybeSingle();
  if (!data) return { ok: false, error: "Entry not found." };
  if (data.ref_type) return { ok: false, error: "This comes from a bill or purchase. Cancel or edit that instead." };
  const q = supabase.from("money_txns").update({ cancelled: true });
  const { error } = data.group_id ? await q.eq("group_id", data.group_id) : await q.eq("id", id);
  if (error) return { ok: false, error: "Couldn't cancel." };
  revalidatePath("/admin/accounts/banks", "layout");
  revalidatePath("/admin/parties", "layout");
  return { ok: true };
}
