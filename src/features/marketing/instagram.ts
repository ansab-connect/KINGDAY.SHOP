import "server-only";
import { z } from "zod";
import { cacheLife, cacheTag } from "next/cache";
import { isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";

/**
 * "Royal Moments": an Admin-managed gallery of real @kingday.official posts
 * (owner's choice; no Meta API token is needed or stored). Kept in
 * store_settings["marketing.instagram_posts"], a public setting.
 */

export const INSTAGRAM_URL = "https://www.instagram.com/kingday.official/";
export const INSTAGRAM_SETTING = "marketing.instagram_posts";
export const INSTAGRAM_TAG = "instagram";

export const MOMENT_KINDS = ["photo", "video", "instagram"] as const;
export type MomentKind = (typeof MOMENT_KINDS)[number];
export const MAX_MOMENTS = 48;
const IG_LINK = /^https:\/\/(www\.)?instagram\.com\/(p|reel|tv)\/[A-Za-z0-9_-]{5,40}\/?(\?.*)?$/;

/** One Royal Moments tile: a photo, a video clip, or an Instagram post/reel link. */
export const instagramPost = z.preprocess(
  // Older saved items had no kind: they were Instagram links (with an optional clip).
  (v) => (v && typeof v === "object" && !("kind" in v) ? { ...v, kind: "instagram" } : v),
  z
    .object({
      kind: z.enum(MOMENT_KINDS),
      /** Instagram link. Required for "instagram"; optional on a photo/video (tap opens it). */
      url: z.union([z.literal(""), z.string().trim().regex(IG_LINK, "Paste the link of a post or reel from instagram.com.")]).default(""),
      image_path: z.union([z.literal(""), z.string().regex(/^instagram\/[a-z0-9-]{6,80}\.(webp|jpg|jpeg|png|avif)$/, "Upload a valid picture.")]).default(""),
      /** MP4/WebM in product-videos/instagram/: plays on its own (muted) while on screen. */
      video_path: z.union([z.literal(""), z.string().regex(/^instagram\/[a-z0-9-]{6,80}\.(mp4|webm)$/, "Upload a valid video.")]).default(""),
      caption: z.string().trim().max(150).default(""),
    })
    .superRefine((p, ctx) => {
      if (p.kind === "photo" && !p.image_path) ctx.addIssue({ code: "custom", message: "Upload the photo (or remove that tile)." });
      if (p.kind === "video" && !p.video_path) ctx.addIssue({ code: "custom", message: "Upload the video clip (or remove that tile)." });
      if (p.kind === "instagram" && !p.url) ctx.addIssue({ code: "custom", message: "Paste the Instagram link (or remove that tile)." });
    }),
);
export type InstagramPost = z.infer<typeof instagramPost>;

export async function getInstagramPosts(): Promise<InstagramPost[]> {
  "use cache";
  cacheTag(INSTAGRAM_TAG);
  cacheLife("hours");
  if (!isSupabaseConfigured) return [];
  try {
    const supabase = createPublicClient();
    const { data } = await supabase.from("store_settings").select("value").eq("key", INSTAGRAM_SETTING).maybeSingle();
    const parsed = z.array(instagramPost).max(MAX_MOMENTS).safeParse((data as { value?: unknown } | null)?.value ?? []);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}
