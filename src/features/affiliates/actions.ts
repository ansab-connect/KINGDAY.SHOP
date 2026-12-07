"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCan } from "@/features/auth/session";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };
const PATH = "/admin/affiliates";
const fail = (e: unknown): Result => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });

const affiliateInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,20}$/, "Code: 3–20 letters/numbers, e.g. ANU10"),
  name: z.string().trim().min(2, "Enter the name").max(80),
  phone: z.string().trim().max(20).regex(/^$|^\+?[0-9 ]{7,20}$/, "Enter a valid phone").default(""),
  upi_id: z.string().trim().max(100).default(""),
  default_percent: z.number().min(0).max(50),
  is_active: z.boolean().default(true),
});

export async function saveAffiliateAction(id: string | null, raw: unknown): Promise<Result> {
  try {
    await assertCan("coupons", id ? "edit" : "create");
    const p = affiliateInput.safeParse(raw);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Please check the form." };
    const row = { ...p.data, phone: p.data.phone || null, upi_id: p.data.upi_id || null };
    const supabase = await createClient();
    const { error } = id ? await supabase.from("affiliates").update(row).eq("id", id) : await supabase.from("affiliates").insert(row);
    if (error) return { ok: false, error: error.code === "23505" ? "This code is already used." : "Couldn't save the affiliate." };
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const rateInput = z.object({
  affiliate_id: z.uuid().nullable(),
  scope: z.enum(["category", "product"]),
  ref_id: z.uuid("Pick a category or product"),
  percent: z.number().min(0).max(50),
});

export async function saveRateAction(raw: unknown): Promise<Result> {
  try {
    await assertCan("coupons", "edit");
    const p = rateInput.safeParse(raw);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Please check the rate." };
    const supabase = await createClient();
    const { error } = await supabase.from("affiliate_rates").upsert(p.data, { onConflict: "affiliate_id,scope,ref_id" });
    if (error) return { ok: false, error: "Couldn't save the rate." };
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteRateAction(id: string): Promise<Result> {
  try {
    await assertCan("coupons", "edit");
    const supabase = await createClient();
    const { error } = await supabase.from("affiliate_rates").delete().eq("id", id);
    if (error) return { ok: false, error: "Couldn't delete the rate." };
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Approve / mark paid / cancel commissions (one or all pending of an affiliate). */
export async function setCommissionStatusAction(ids: string[], status: "approved" | "paid" | "cancelled"): Promise<Result> {
  try {
    await assertCan("coupons", "edit");
    const list = z.array(z.uuid()).min(1).max(500).safeParse(ids);
    if (!list.success) return { ok: false, error: "Nothing selected." };
    const supabase = await createClient();
    const { error } = await supabase
      .from("affiliate_commissions")
      .update({ status, ...(status === "paid" ? { paid_at: new Date().toISOString() } : {}) })
      .in("id", list.data)
      .neq("status", "paid");
    if (error) return { ok: false, error: "Couldn't update." };
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
