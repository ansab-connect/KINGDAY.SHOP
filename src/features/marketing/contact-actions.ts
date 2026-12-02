"use server";

import { refresh, revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { assertCan } from "@/features/auth/session";
import { COMPANY_TAG } from "@/features/company";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

const link = z.union([z.literal(""), z.string().trim().url("Links must start with https://").max(500)]);
const contactSchema = z.object({
  phone: z.union([z.literal(""), z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/, "Phone: numbers only, e.g. +91 97459 39660")]),
  whatsapp: z.string().trim().transform((v) => v.replace(/\D/g, "")).pipe(z.string().regex(/^[0-9]{10,15}$/, "WhatsApp: digits with country code, e.g. 919745939660")),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email address.")]),
  address: z.string().trim().max(300),
  maps_url: link,
  hours: z.string().trim().max(300),
  instagram: z.string().trim().max(200),
  facebook: link,
  youtube: link,
  linkedin: link,
  x: link,
});

/**
 * Website → Contact Settings. Saves only the contact fields of the company profile
 * (store_settings "best_fit.company"); name, GSTIN and invoice text stay Super Admin only.
 * Every contact block on the site (footer, Contact page, WhatsApp buttons) reads from here.
 */
export async function saveContactAction(input: unknown): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured) return { ok: false, error: "Needs Supabase." };
  try {
    await assertCan("cms", "edit");
  } catch {
    return { ok: false, error: "You don't have permission to edit website content." };
  }
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the details." };
  const admin = createAdminClient();
  const { data } = await admin.from("store_settings").select("value").eq("key", "best_fit.company").maybeSingle();
  const current = ((data as { value: Record<string, unknown> } | null)?.value ?? {}) as Record<string, unknown>;
  const { error } = await admin
    .from("store_settings")
    .upsert({ key: "best_fit.company", value: { ...current, ...parsed.data }, is_public: true }, { onConflict: "key" });
  if (error) return { ok: false, error: "Couldn't save. Please try again." };
  updateTag(COMPANY_TAG);
  revalidatePath("/", "layout");
  refresh();
  return { ok: true };
}
