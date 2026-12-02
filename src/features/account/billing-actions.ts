"use server";

import { revalidatePath } from "next/cache";
import { billingAddressSchema } from "@/features/account/billing-address";
import { getCurrentUser } from "@/features/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

/**
 * Save the signed-in customer's billing address (profile). It is never copied from, or into,
 * a delivery address; each new order keeps a snapshot of it.
 */
export async function saveBillingAddressAction(input: unknown): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Accounts are not connected yet." };
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please sign in again." };
  const parsed = billingAddressSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Please check the address." };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ billing_address: parsed.data }).eq("id", user.id);
  if (error) return { ok: false, message: "Couldn't save. Please try again." };
  revalidatePath("/account/addresses");
  return { ok: true, message: "Billing address saved. New orders use it on your bill." };
}

export async function clearBillingAddressAction(): Promise<{ ok: boolean; message: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Please sign in again." };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ billing_address: null }).eq("id", user.id);
  if (error) return { ok: false, message: "Couldn't remove it." };
  revalidatePath("/account/addresses");
  return { ok: true, message: "Billing address removed. Bills will show your account name and phone." };
}
