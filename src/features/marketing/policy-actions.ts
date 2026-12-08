"use server";

import { refresh, updateTag } from "next/cache";
import { assertCan } from "@/features/auth/session";
import { isPolicySlug, parsePolicies, POLICIES_SETTING, POLICIES_TAG, POLICY_MAX } from "@/features/marketing/policies-config";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/** Website → Policies: saves one policy's text (the others are kept as they are). */
export async function savePolicyAction(slug: string, body: string): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured) return { ok: false, error: "Needs Supabase." };
  let me: { id: string };
  try {
    me = await assertCan("cms", "edit");
  } catch {
    return { ok: false, error: "You don't have permission to edit website content." };
  }
  if (!isPolicySlug(slug)) return { ok: false, error: "Unknown policy." };
  if (typeof body !== "string") return { ok: false, error: "Please enter the policy text." };
  const text = body.trim();
  if (text.length > POLICY_MAX) return { ok: false, error: `Too long: keep it under ${POLICY_MAX.toLocaleString("en-IN")} characters.` };

  const admin = createAdminClient();
  const { data } = await admin.from("store_settings").select("value").eq("key", POLICIES_SETTING).maybeSingle();
  const all = parsePolicies((data as { value?: unknown } | null)?.value);
  all[slug] = { body: text, updatedAt: new Date().toISOString() };
  const { error } = await admin.from("store_settings").upsert({ key: POLICIES_SETTING, value: all, is_public: true, updated_by: me.id }, { onConflict: "key" });
  if (error) return { ok: false, error: "Couldn't save. Please try again." };
  updateTag(POLICIES_TAG);
  refresh();
  return { ok: true };
}
