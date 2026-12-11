"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertCan } from "@/features/auth/session";
import { formatMobile, mobileLoginEmail, normalizeMobile } from "@/features/customer/mobile";
import { createAdminClient } from "@/lib/supabase/admin";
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
  /** What earns commission: the whole website, only chosen categories, or only chosen products. */
  earn_on: z.enum(["all", "category", "product"]).default("all"),
  /** Partner portal sign-in (mobile = phone above). Empty = leave the sign-in as it is. */
  password: z.union([z.literal(""), z.string().min(6, "Password: at least 6 characters").max(72)]).default(""),
});

/** Create or reuse the partner's sign-in (mobile + password, same as the store login). */
async function partnerLogin(phone: string, name: string, password: string): Promise<{ userId: string } | { error: string }> {
  const mobile = normalizeMobile(phone);
  if (!mobile) return { error: "Enter the partner's mobile number to give them a sign-in." };
  const admin = createAdminClient();
  const { data: prof } = await admin.from("profiles").select("id").eq("mobile_e164", mobile).maybeSingle();
  if (prof) {
    const id = (prof as { id: string }).id;
    const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", id);
    if (((roles ?? []) as { role: string }[]).some((r) => r.role !== "customer")) return { error: "This mobile belongs to a staff account. Use another number for the partner." };
    const { error } = await admin.auth.admin.updateUserById(id, { password });
    return error ? { error: "Couldn't set the password. Try a longer one." } : { userId: id };
  }
  const { data, error } = await admin.auth.admin.createUser({ email: mobileLoginEmail(mobile), password, email_confirm: true, user_metadata: { full_name: name } });
  if (error || !data.user) return { error: /password/i.test(error?.message ?? "") ? "That password is too weak. Use a longer one." : "Couldn't create the partner's sign-in." };
  await admin.from("profiles").update({ full_name: name, phone: formatMobile(mobile) }).eq("id", data.user.id);
  return { userId: data.user.id };
}

export async function saveAffiliateAction(id: string | null, raw: unknown): Promise<Result> {
  try {
    await assertCan("coupons", id ? "edit" : "create");
    const p = affiliateInput.safeParse(raw);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Please check the form." };
    const { earn_on, password, ...base } = p.data;
    const row = { ...base, phone: base.phone || null, upi_id: base.upi_id || null };
    const supabase = await createClient();
    const { data, error } = id ? await supabase.from("affiliates").update(row).eq("id", id).select("id").single() : await supabase.from("affiliates").insert(row).select("id").single();
    if (error || !data) return { ok: false, error: error?.code === "23505" ? "This code is already used." : "Couldn't save the partner." };
    const affId = (data as { id: string }).id;
    const extra: { earn_on: string; user_id?: string } = { earn_on };
    if (password) {
      const login = await partnerLogin(base.phone, base.name, password);
      if ("error" in login) return { ok: false, error: `Partner saved, but: ${login.error}` };
      extra.user_id = login.userId;
    }
    const { error: e2 } = await supabase.from("affiliates").update(extra).eq("id", affId);
    if (e2) return { ok: false, error: e2.code === "23505" ? "This mobile is already linked to another partner." : "Partner saved. Sign-in and 'earn on' need database update 0068." };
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

/** Turn a partner on/off (off: link stops earning, portal closes; history kept). */
export async function setPartnerActiveAction(id: string, active: boolean): Promise<Result> {
  try {
    await assertCan("coupons", "edit");
    if (!z.uuid().safeParse(id).success) return { ok: false, error: "Unknown partner." };
    const { error } = await (await createClient()).from("affiliates").update({ is_active: active }).eq("id", id);
    if (error) return { ok: false, error: "Couldn't update the partner." };
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Delete a partner with their rules and commission history. Their sign-in account stays (as a customer). */
export async function deletePartnerAction(id: string): Promise<Result> {
  try {
    await assertCan("coupons", "delete");
    if (!z.uuid().safeParse(id).success) return { ok: false, error: "Unknown partner." };
    const { error } = await (await createClient()).from("affiliates").delete().eq("id", id);
    if (error) return { ok: false, error: "Couldn't delete the partner." };
    revalidatePath(PATH);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
