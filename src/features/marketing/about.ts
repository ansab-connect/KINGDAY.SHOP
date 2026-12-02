import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { ABOUT_SETTING, ABOUT_TAG, defaultAbout, parseAbout, type AboutContent } from "@/features/marketing/about-config";
import { isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";

/** About Us content (cached; refreshed the moment an admin saves it). */
export async function getAbout(): Promise<AboutContent> {
  "use cache";
  cacheTag(ABOUT_TAG);
  cacheLife("hours");
  if (!isSupabaseConfigured) return defaultAbout();
  try {
    const { data } = await createPublicClient().from("store_settings").select("value").eq("key", ABOUT_SETTING).maybeSingle();
    return parseAbout((data as { value?: unknown } | null)?.value);
  } catch {
    return defaultAbout();
  }
}
