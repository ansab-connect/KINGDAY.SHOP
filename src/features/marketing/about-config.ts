import { z } from "zod";

/**
 * About Us page content, edited in Admin → Website → About Us and kept in
 * store_settings["marketing.about"] (a public setting). Images live in the public
 * category-images bucket under about/.
 */
export const ABOUT_SETTING = "marketing.about";
export const ABOUT_TAG = "about";
export const ABOUT_FOLDER = "about";

const imagePath = z.string().regex(/^about\/[a-z0-9-]{6,80}\.(webp|jpg|jpeg|png|avif)$/, "Upload a valid picture.");
const optionalUrl = z.union([z.literal(""), z.string().trim().url("Use a full link starting with https://").max(300)]).default("");
const text = (max: number) => z.string().trim().max(max).default("");

export const aboutPerson = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(2, "Each person needs a name.").max(80),
  designation: text(80),
  photo: z.union([z.literal(""), imagePath]).default(""),
  bio: text(800),
  active: z.boolean().default(true),
  socials: z
    .object({ instagram: optionalUrl, facebook: optionalUrl, linkedin: optionalUrl, x: optionalUrl, youtube: optionalUrl, website: optionalUrl })
    .default({ instagram: "", facebook: "", linkedin: "", x: "", youtube: "", website: "" }),
});
export type AboutPerson = z.infer<typeof aboutPerson>;

export const aboutSection = z.object({
  id: z.string().min(1).max(40),
  title: z.string().trim().min(2, "Each section needs a title.").max(60),
  active: z.boolean().default(true),
  people: z.array(aboutPerson).max(40).default([]),
});
export type AboutSection = z.infer<typeof aboutSection>;

export const GALLERY_KEYS = ["company", "office", "team", "achievements"] as const;
export type GalleryKey = (typeof GALLERY_KEYS)[number];
export const GALLERY_LABELS: Record<GalleryKey, string> = { company: "Company", office: "Office", team: "Team", achievements: "Achievements" };

const galleryImage = z.object({ path: imagePath, caption: text(120) });
export type GalleryImage = z.infer<typeof galleryImage>;

export const aboutContent = z.object({
  headline: text(120),
  intro: text(1500),
  story: text(4000),
  vision: text(1000),
  mission: text(1000),
  achievements: z.array(z.object({ title: z.string().trim().min(1).max(80), detail: text(300) })).max(20).default([]),
  sections: z.array(aboutSection).max(8).default([]),
  galleries: z
    .object({
      company: z.array(galleryImage).max(30).default([]),
      office: z.array(galleryImage).max(30).default([]),
      team: z.array(galleryImage).max(30).default([]),
      achievements: z.array(galleryImage).max(30).default([]),
    })
    .default({ company: [], office: [], team: [], achievements: [] }),
});
export type AboutContent = z.infer<typeof aboutContent>;

/** Starting content: the four sections the owner asked for, empty, plus the old About text. */
export function defaultAbout(): AboutContent {
  const section = (id: string, title: string): AboutSection => ({ id, title, active: true, people: [] });
  return {
    headline: "Made for little royals and the people who love them",
    intro:
      "KING DAY is a premium kids' lifestyle and mobility store. We bring together electric jeeps and cars, bikes, scooters, tricycles, bicycles, toys and baby accessories, chosen for families who want the best for their children.",
    story: "We believe a first ride is a milestone. That's why every product we offer has to be safe, well-made and worthy of the smile it brings.",
    vision: "",
    mission: "",
    achievements: [],
    sections: [section("founder", "Founder"), section("co-founder", "Co-Founder"), section("chairman", "Chairman"), section("management", "Management Team")],
    galleries: { company: [], office: [], team: [], achievements: [] },
  };
}

/** Parse saved JSON; anything broken falls back to the defaults (the page never breaks). */
export function parseAbout(value: unknown): AboutContent {
  if (!value || typeof value !== "object") return defaultAbout();
  const parsed = aboutContent.safeParse(value);
  return parsed.success ? parsed.data : defaultAbout();
}
