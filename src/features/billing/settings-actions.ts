"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { assertCan } from "@/features/auth/session";
import { GSTIN_RE } from "@/features/billing/gst-invoice";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const t = (max: number) => z.string().trim().max(max);
const gstin = z.union([z.literal(""), z.string().trim().toUpperCase().regex(GSTIN_RE, "GSTIN should be 15 letters/numbers, e.g. 32ABCDE1234F1Z5")]);
const schema = z.object({
  estimate: z.object({ name: t(80).min(2, "Estimate: enter the shop name."), address: t(300), phone: t(30) }),
  gstSeller: z.object({ legal_name: t(120), address: t(400), state: t(60), gstin, phone: t(30), email: z.union([z.literal(""), z.string().trim().email("Enter a valid email.")]), pan: t(10) }),
  bestFit: z.object({ name: t(80).min(2, "BEST FIT: enter the name shown on invoices."), legal_name: t(120), address: t(400), phone: t(30), email: z.union([z.literal(""), z.string().trim().email("Enter a valid email.")]), gstin }),
  numbering: z.object({ prefix: t(20), next_value: z.coerce.number().int().min(1).max(99_999_999) }).nullable(),
});

/**
 * Settings → Billing & legal details. Only what is typed here is printed on documents:
 * nothing is made up. Changing details never alters invoices already issued (they keep a snapshot).
 */
export async function saveBillingSettingsAction(input: unknown): Promise<{ ok: boolean; message: string }> {
  try {
    await assertCan("settings", "edit");
  } catch {
    return { ok: false, message: "You don't have permission to change settings." };
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Please check the details." };
  const v = parsed.data;
  const admin = createAdminClient();
  const { error } = await admin.from("store_settings").upsert(
    [
      { key: "billing.estimate", value: v.estimate, is_public: false },
      { key: "billing.gst_seller", value: v.gstSeller, is_public: false },
      { key: "billing.best_fit", value: v.bestFit, is_public: false },
    ],
    { onConflict: "key" },
  );
  if (error) return { ok: false, message: "Couldn't save the details." };
  if (v.numbering) {
    const supabase = await createClient();
    const { data } = await supabase.rpc("gst_invoice_numbering");
    const cur = (data as { prefix: string; next_value: number }[] | null)?.[0];
    if (cur && (cur.prefix !== v.numbering.prefix || Number(cur.next_value) !== v.numbering.next_value)) {
      const { error: e } = await supabase.rpc("set_gst_invoice_numbering", { p_prefix: v.numbering.prefix, p_next: v.numbering.next_value });
      if (e) return { ok: false, message: `Details saved, numbering not changed: ${e.message.replace(/^.*?: /, "")}` };
    }
  }
  refresh();
  return { ok: true, message: "Billing & legal details saved. New documents use them; issued invoices keep what they printed." };
}
