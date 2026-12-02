"use server";

import { refresh, updateTag } from "next/cache";
import { assertCan } from "@/features/auth/session";
import { BEST_FIT_SITE_TAG, STATS_SETTING, statsSchema } from "@/features/best-fit/site-config";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";

/** Save BEST FIT → Website Statistics. Needs the BEST FIT edit permission. */
export async function saveBestFitStatsAction(value: unknown): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured) return { ok: false, error: "Needs Supabase." };
  try {
    await assertCan("best_fit", "edit");
  } catch {
    return { ok: false, error: "You don't have permission to edit BEST FIT settings." };
  }
  const parsed = statsSchema.safeParse(value);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the statistics." };
  const keys = parsed.data.items.map((i) => i.key);
  if (new Set(keys).size !== keys.length) return { ok: false, error: "Two statistics have the same key." };
  const { error } = await createAdminClient().from("store_settings").upsert({ key: STATS_SETTING, value: parsed.data, is_public: true }, { onConflict: "key" });
  if (error) return { ok: false, error: "Couldn't save. Please try again." };
  updateTag(BEST_FIT_SITE_TAG);
  refresh();
  return { ok: true };
}

/** Service centre edits (BEST FIT → Nearby Service Centre) refresh the public BEST FIT pages. */
export async function refreshBestFitSiteAction(): Promise<void> {
  try {
    await assertCan("service", "view");
  } catch {
    return;
  }
  updateTag(BEST_FIT_SITE_TAG);
}
