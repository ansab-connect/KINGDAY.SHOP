"use server";

import { refresh, revalidatePath, updateTag } from "next/cache";
import { assertCan } from "@/features/auth/session";
import { ABOUT_SETTING, ABOUT_TAG, aboutContent } from "@/features/marketing/about-config";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/** Save the whole About Us page (Website → About Us). Needs the Website (cms) edit permission. */
export async function saveAboutAction(value: unknown): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured) return { ok: false, error: "Needs Supabase." };
  try {
    await assertCan("cms", "edit");
  } catch {
    return { ok: false, error: "You don't have permission to edit website content." };
  }
  const parsed = aboutContent.safeParse(value);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the details." };
  const ids = new Set<string>();
  for (const s of parsed.data.sections) {
    for (const id of [s.id, ...s.people.map((p) => p.id)]) {
      if (ids.has(id)) return { ok: false, error: "Two items have the same id. Reload the page and try again." };
      ids.add(id);
    }
  }
  const { error } = await createAdminClient()
    .from("store_settings")
    .upsert({ key: ABOUT_SETTING, value: parsed.data, is_public: true }, { onConflict: "key" });
  if (error) return { ok: false, error: "Couldn't save. Please try again." };
  updateTag(ABOUT_TAG);
  revalidatePath("/about");
  refresh();
  return { ok: true };
}
