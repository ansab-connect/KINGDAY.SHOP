import "server-only";
import { z } from "zod";
import { cacheLife, cacheTag } from "next/cache";
import { isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * "Our Little Kings & Queens": photos of kids with their KING DAY ride, shown as an
 * auto-scrolling strip on the homepage. Admin → Little Kings & Queens; kept in
 * store_settings["marketing.little_royals"] (public), photos in category-images/little-royals/.
 */
export const LITTLE_ROYALS_SETTING = "marketing.little_royals";
export const LITTLE_ROYALS_TAG = "little-royals";
export const MAX_LITTLE_ROYALS = 40;

export const littleRoyal = z.object({
  image_path: z.string().regex(/^little-royals\/[a-z0-9-]{6,80}\.(webp|jpg|jpeg|png|avif)$/, "Upload a valid photo."),
  /** First name / title, e.g. "Prince Ayaan". */
  name: z.string().trim().max(40).default(""),
  /** Small line, e.g. "Electric Jeep · Kozhikode". */
  caption: z.string().trim().max(60).default(""),
});
export type LittleRoyal = z.infer<typeof littleRoyal>;

export async function getLittleRoyals(): Promise<LittleRoyal[]> {
  "use cache";
  cacheTag(LITTLE_ROYALS_TAG);
  cacheLife("hours");
  if (!isSupabaseConfigured) return [];
  try {
    const { data } = await createPublicClient().from("store_settings").select("value").eq("key", LITTLE_ROYALS_SETTING).maybeSingle();
    const parsed = z.array(littleRoyal).max(MAX_LITTLE_ROYALS).safeParse((data as { value?: unknown } | null)?.value ?? []);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}
