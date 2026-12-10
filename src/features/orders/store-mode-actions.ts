"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { can, getCurrentUser } from "@/features/auth/session";
import { fail, ok, type FormState } from "@/features/forms";
import { createAdminClient } from "@/lib/supabase/admin";

/** Makes a new counter QR. The old printed QR stops giving store orders at once. */
export async function rotateStoreKeyAction(): Promise<FormState> {
  const me = await getCurrentUser();
  if (!me || !can(me, "settings", "edit")) return fail("Only staff who can edit settings can make a new QR.");
  const key = randomBytes(18).toString("hex");
  const { error } = await createAdminClient()
    .from("store_settings")
    .upsert({ key: "checkout.store_key", value: key, is_public: false, updated_by: me.id }, { onConflict: "key" });
  if (error) return fail("Couldn't make a new QR. Please try again.");
  revalidatePath("/admin/billing/counter-qr");
  return ok("New QR made. Print it and replace the old one at the counter.");
}
