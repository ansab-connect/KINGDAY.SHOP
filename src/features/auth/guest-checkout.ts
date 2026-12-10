"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentUser } from "@/features/auth/session";
import { saveAddressAction } from "@/features/account/actions";
import { fail, fieldErrorsOf, ok, type FormState } from "@/features/forms";
import { formatMobile, mobileLoginEmail, normalizeMobile } from "@/features/customer/mobile";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Guest checkout: a new customer types only name, mobile and delivery address — no
 * password. We make the account for them (as the counter bill does), sign them in on this
 * device and save the address, so checkout continues exactly as for a signed-in customer.
 *
 * - New mobile number: the account is keyed by it, like a registered mobile-only account.
 *   Registering later with the same number takes this account over (see signUp), so the
 *   orders stay with the customer.
 * - Number already has an account: we never sign anyone in to it (that would show its
 *   addresses and orders to whoever typed the number). A separate guest account is made;
 *   the order still carries the mobile number.
 */
const schema = z.object({
  full_name: z.string().trim().min(2, "Enter your name.").max(120),
  phone: z.string().trim().min(7, "Enter your mobile number.").max(20),
  line1: z.string().trim().min(3, "Enter the address.").max(200),
  landmark: z.string().trim().max(120).optional(),
  city: z.string().trim().min(2, "Enter the city.").max(80),
  state: z.string().trim().min(2, "Enter the state.").max(80),
  postal_code: z.string().trim().regex(/^[1-9][0-9]{5}$/, "Enter a 6-digit PIN code."),
});

export async function guestCheckoutAction(prev: FormState, fd: FormData): Promise<FormState> {
  if (!isSupabaseConfigured) return fail("Online ordering isn't available yet. Please order on WhatsApp.");
  // Signed in already (another tab, or a second submit): just save the address.
  if (await getCurrentUser()) return saveAddressAction(prev, fd);
  // Bots fill every field; people never see this one.
  if (String(fd.get("company") ?? "")) return fail("Please try again.");

  const parsed = schema.safeParse(
    Object.fromEntries(["full_name", "phone", "line1", "landmark", "city", "state", "postal_code"].map((k) => [k, (fd.get(k) as string | null) ?? ""])),
  );
  if (!parsed.success) return fail("Please check the highlighted fields.", fieldErrorsOf(parsed.error));
  const mobile = normalizeMobile(parsed.data.phone);
  if (!mobile || !/^\+91[6-9]\d{9}$/.test(mobile)) return fail("Please check the highlighted fields.", { phone: "Enter a 10-digit mobile number." });

  let admin: ReturnType<typeof createAdminClient>;
  try {
    admin = createAdminClient();
  } catch {
    return fail("We couldn't continue. Please try again, or order on WhatsApp.");
  }

  const { data: taken } = await admin.from("profiles").select("id").eq("mobile_e164", mobile).maybeSingle();
  const ownNumber = !taken;
  const email = ownNumber ? mobileLoginEmail(mobile) : `guest-${randomUUID().replace(/-/g, "")}@customers.kingday.in`;
  const password = `${randomUUID()}Aa1!${randomUUID()}`.slice(0, 72);
  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.full_name, created_by: "guest" },
  });
  if (error || !created.user) return fail("We couldn't continue. Please try again, or order on WhatsApp.");
  if (ownNumber) {
    const { error: phoneError } = await admin
      .from("profiles")
      .update({ full_name: parsed.data.full_name, phone: formatMobile(mobile) })
      .eq("id", created.user.id);
    // Someone took the number a moment ago: keep the account as a guest without it.
    if (phoneError) await admin.from("profiles").update({ full_name: parsed.data.full_name }).eq("id", created.user.id);
  } else {
    await admin.from("profiles").update({ full_name: parsed.data.full_name }).eq("id", created.user.id);
  }

  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
  if (signInError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return fail("We couldn't continue. Please try again, or order on WhatsApp.");
  }
  // Same client: it now acts as the new customer, so RLS applies to the address.
  const { error: addrError } = await supabase.from("addresses").insert({
    user_id: created.user.id,
    full_name: parsed.data.full_name,
    phone: formatMobile(mobile),
    line1: parsed.data.line1,
    landmark: parsed.data.landmark || null,
    city: parsed.data.city,
    state: parsed.data.state,
    postal_code: parsed.data.postal_code,
    is_default: true,
  });
  if (addrError) return fail("Your details are saved, but the address wasn't. Please add it again.");
  revalidatePath("/checkout");
  return ok("Saved. Choose how to pay.");
}
