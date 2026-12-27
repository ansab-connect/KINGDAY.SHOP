import { z } from "zod";

/**
 * Homepage hero themes (Default, seasons, festivals, campaigns), kept in the public
 * store setting "marketing.hero_themes". Nothing about a festival is hard-coded in the hero:
 * it draws whatever theme resolveHeroTheme() picks for today.
 */

export const HERO_THEMES_SETTING = "marketing.hero_themes";
export const HERO_THEMES_TAG = "hero-themes";

export const EFFECTS = ["sparkles", "snow", "sun", "confetti", "lights", "petals", "stars"] as const;
export const COSTUMES = ["none", "santa", "beanie", "party", "sunglasses", "flowers"] as const;
export const SCENES = ["castle", "park", "road", "beach", "night"] as const;
export const KINDS = ["default", "season", "festival"] as const;
/**
 * Whole-site festive decorations (garland, snow, festive scene above the footer).
 * "auto" picks the pack from the theme (id/name/costume); add a festival by adding its key
 * here and a pack in components/store/season-decor.tsx. "snowfall" (falling snow and gifts) and
 * "newyear" (falling gold confetti and stars) are light packs the STANDARD theme may also wear, so the
 * normal look stays.
 */
export const DECORS = ["auto", "none", "christmas", "snowfall", "newyear"] as const;
export type Decor = (typeof DECORS)[number];
/** Light packs: they only add falling bits, so the STANDARD theme may wear them too. */
export const LIGHT_DECORS: readonly Decor[] = ["snowfall", "newyear"];
/** Which product cards wear the festive look: every card, cards of chosen categories, or chosen products. */
export const CARD_SCOPES = ["all", "categories", "products"] as const;
export const decorCards = z.object({
  scope: z.enum(CARD_SCOPES).default("all"),
  category_slugs: z.array(z.string().regex(/^[a-z0-9-]{1,80}$/)).max(40).default([]),
  product_ids: z.array(z.string().uuid()).max(100, "Pick at most 100 products.").default([]),
  /** Never decorated (grown-up and electric bicycles by default). */
  exclude_slugs: z.array(z.string().regex(/^[a-z0-9-]{1,80}$/)).max(40).default(["electric-cycles", "mens-bicycles", "womens-bicycles"]),
});
export const DEFAULT_DECOR_CARDS: DecorCards = { scope: "all", category_slugs: [], product_ids: [], exclude_slugs: ["electric-cycles", "mens-bicycles", "womens-bicycles"] };
export type DecorCards = z.infer<typeof decorCards>;

export type Effect = (typeof EFFECTS)[number];
export type Costume = (typeof COSTUMES)[number];
export type SceneKey = (typeof SCENES)[number];

const hex = z.string().regex(/^#[0-9a-f]{6}$/i, "Use a colour like #4B0082.");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");

export const heroScene = z.object({
  preset: z.enum(SCENES),
  /** Optional uploaded banner image (bucket category-images, folder hero/). */
  image_path: z
    .string()
    .regex(/^hero\/[a-z0-9-]{6,80}\.(webp|jpg|jpeg|png|avif)$/)
    .nullable(),
});

const bannerImage = z
  .string()
  .regex(/^hero\/[a-z0-9-]{6,80}\.(webp|jpg|jpeg|png|avif)$/)
  .nullable();

/** Internal path ("/shop", "/categories/jcb") or a full https:// link. */
const ctaHref = z
  .string()
  .trim()
  .max(300)
  .refine((s) => s === "" || /^\/[^/\\]/.test(s) || s === "/" || /^https:\/\/[^\s]+$/.test(s), "Link must start with / or https://");

/** Campaign hero banner: the first homepage section while this campaign is live. */
export const heroBanner = z.object({
  desktop_path: bannerImage.default(null),
  mobile_path: bannerImage.default(null),
  headline: z.string().trim().max(60, "Headline: at most 60 characters.").default(""),
  subtitle: z.string().trim().max(140, "Subtitle: at most 140 characters.").default(""),
  cta_text: z.string().trim().max(30, "Button text: at most 30 characters.").default(""),
  cta_href: ctaHref.default(""),
  product_ids: z.array(z.string().uuid()).max(8, "Pick at most 8 featured products.").default([]),
});
export const EMPTY_BANNER: HeroBanner = { desktop_path: null, mobile_path: null, headline: "", subtitle: "", cta_text: "", cta_href: "", product_ids: [] };

export const heroTheme = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{2,40}$/),
    name: z.string().trim().min(2, "Name the theme.").max(40),
    kind: z.enum(KINDS),
    enabled: z.boolean(),
    starts_on: day.nullable(),
    ends_on: day.nullable(),
    /** Repeat every year on the same dates (month and day only). */
    yearly: z.boolean(),
    sky: z.tuple([hex, hex]),
    accent: hex,
    effect: z.enum(EFFECTS),
    costume: z.enum(COSTUMES),
    /** Site-wide decorations; missing = "auto". */
    decor: z.enum(DECORS).optional(),
    /** Festive product cards; missing = every card. */
    decor_cards: decorCards.optional(),
    scenes: z.array(heroScene).min(1, "Add at least one scene.").max(4, "Use at most 4 scenes."),
    banner: heroBanner.default(() => ({ ...EMPTY_BANNER })),
  })
  .superRefine((t, ctx) => {
    if (t.kind === "default") return;
    if (!t.starts_on || !t.ends_on) ctx.addIssue({ code: "custom", path: ["starts_on"], message: `${t.name}: set a start and end date.` });
    else if (!t.yearly && t.ends_on < t.starts_on) ctx.addIssue({ code: "custom", path: ["ends_on"], message: `${t.name}: the end date is before the start date.` });
  });

/**
 * auto = by dates (festival > season > default); standard = always the default KING DAY hero;
 * campaign = the one campaign the admin activated (active_id), whatever the date.
 */
export const MODES = ["auto", "standard", "campaign"] as const;

export const heroThemesValue = z.object({
  default_id: z.string(),
  mode: z.enum(MODES).default("auto"),
  active_id: z.string().nullable().default(null),
  themes: z.array(heroTheme).min(1).max(30, "Use at most 30 themes."),
});

export type HeroScene = z.infer<typeof heroScene>;
export type HeroBanner = z.infer<typeof heroBanner>;
export type HeroTheme = z.infer<typeof heroTheme>;
export type HeroThemesValue = z.infer<typeof heroThemesValue>;

const scenes = (...keys: SceneKey[]): HeroScene[] => keys.map((preset) => ({ preset, image_path: null }));
const base = (t: Omit<HeroTheme, "banner">): HeroTheme => ({ ...t, banner: { ...EMPTY_BANNER } });
const banner = (headline: string, subtitle: string, cta_text = "Shop the sale", cta_href = "/offers"): HeroBanner => ({ ...EMPTY_BANNER, headline, subtitle, cta_text, cta_href });

/**
 * Ready-made monthly sale campaigns the admin can add with one click (then edit, upload
 * banners and activate). They are only starting data, saved like any other theme.
 */
type Starter = Omit<HeroTheme, "kind" | "enabled" | "yearly" | "costume" | "scenes"> & Partial<Pick<HeroTheme, "costume">>;
const starter = (s: Starter): HeroTheme => ({ kind: "season", enabled: true, yearly: true, costume: "none", scenes: scenes("park", "road", "castle"), ...s });
export const MONTHLY_CAMPAIGNS: HeroTheme[] = [
  starter({ id: "january-new-year", name: "January · New Year", starts_on: "2027-01-01", ends_on: "2027-01-31", sky: ["#0b0b2b", "#3a1b6b"], accent: "#ffd700", effect: "confetti", costume: "party", banner: banner("NEW YEAR, NEW MOVES", "Start the year with a new ride. Fresh deals on jeeps, bikes and cycles.") }),
  starter({ id: "february-gift-love", name: "February · Gift More Love", starts_on: "2027-02-01", ends_on: "2027-02-28", sky: ["#5a0f3c", "#d6336c"], accent: "#ffd1dc", effect: "petals", banner: banner("GIFT MORE LOVE", "The perfect gift for the little ones you love.") }),
  starter({ id: "march-summer", name: "March · Summer Starts Here", starts_on: "2027-03-01", ends_on: "2027-03-31", sky: ["#ff9f1c", "#ffd56b"], accent: "#ff6b00", effect: "sun", costume: "sunglasses", banner: banner("SUMMER STARTS HERE", "Holiday rides for long summer days.") }),
  starter({ id: "april-adventure", name: "April · Adventure Awaits", starts_on: "2027-04-01", ends_on: "2027-04-30", sky: ["#0f5132", "#4caf50"], accent: "#ffd166", effect: "sun", banner: banner("ADVENTURE AWAITS", "Off-road jeeps and bikes for every young explorer.") }),
  starter({ id: "august-freedom", name: "August · Freedom to Move", starts_on: "2027-08-01", ends_on: "2027-08-31", sky: ["#ff9933", "#138808"], accent: "#ffffff", effect: "confetti", banner: banner("FREEDOM TO MOVE", "Independence Day offers on every ride.") }),
  starter({ id: "september-celebrate", name: "September · Celebrate Together", starts_on: "2027-09-01", ends_on: "2027-09-30", sky: ["#fff3c4", "#ffb627"], accent: "#e85d04", effect: "petals", costume: "flowers", banner: banner("CELEBRATE TOGETHER", "Onam season offers for the whole family.") }),
  starter({ id: "december-christmas", name: "December · Make Christmas Magical", starts_on: "2026-12-01", ends_on: "2026-12-31", sky: ["#0f3d2e", "#7a1020"], accent: "#ffd166", effect: "snow", costume: "santa", banner: banner("MAKE CHRISTMAS MAGICAL", "Christmas gifts they will never forget.") }),
];

/** Built-in themes used until the admin saves their own. */
export const DEFAULT_HERO_THEMES: HeroThemesValue = {
  default_id: "royal",
  mode: "auto",
  active_id: null,
  themes: [
    base({ id: "royal", name: "KING DAY Royal", kind: "default", enabled: true, starts_on: null, ends_on: null, yearly: false, sky: ["#1a0f2e", "#4b0082"], accent: "#d4af37", effect: "sparkles", costume: "none", scenes: scenes("castle", "park", "road", "night") }),
    base({ id: "summer", name: "Summer", kind: "season", enabled: true, starts_on: "2027-03-15", ends_on: "2027-05-31", yearly: true, sky: ["#ffb347", "#ffd56b"], accent: "#ff7a00", effect: "sun", costume: "sunglasses", scenes: scenes("beach", "park", "road") }),
    base({ id: "winter", name: "Winter", kind: "season", enabled: false, starts_on: "2026-12-01", ends_on: "2027-01-31", yearly: true, sky: ["#5b7db8", "#c9dcf5"], accent: "#ffffff", effect: "snow", costume: "beanie", scenes: scenes("park", "night", "castle") }),
    base({ id: "christmas", name: "Christmas", kind: "festival", enabled: true, starts_on: "2026-12-15", ends_on: "2026-12-27", yearly: true, sky: ["#0f3d2e", "#7a1020"], accent: "#ffd166", effect: "snow", costume: "santa", scenes: scenes("night", "castle", "park") }),
    base({ id: "new-year", name: "New Year", kind: "festival", enabled: true, starts_on: "2026-12-28", ends_on: "2027-01-03", yearly: true, sky: ["#0b0b2b", "#3a1b6b"], accent: "#ffd700", effect: "confetti", costume: "party", scenes: scenes("night", "castle", "road") }),
    base({ id: "onam", name: "Onam", kind: "festival", enabled: false, starts_on: "2027-09-01", ends_on: "2027-09-14", yearly: false, sky: ["#fff3c4", "#ffb627"], accent: "#e85d04", effect: "petals", costume: "flowers", scenes: scenes("park", "road", "castle") }),
  ],
};

/** Month-day of a YYYY-MM-DD date. */
const md = (d: string) => d.slice(5);

export function isThemeLive(t: HeroTheme, today: string): boolean {
  if (!t.enabled || t.kind === "default" || !t.starts_on || !t.ends_on) return false;
  if (!t.yearly) return t.starts_on <= today && today <= t.ends_on;
  const [s, e, n] = [md(t.starts_on), md(t.ends_on), md(today)];
  return s <= e ? s <= n && n <= e : n >= s || n <= e; // wraps over New Year
}

/**
 * STANDARD: the default theme. An activated campaign: that campaign. Automatic: festival
 * campaigns beat seasons, seasons beat the default theme.
 */
export function resolveHeroTheme(value: HeroThemesValue, today: string): HeroTheme {
  const fallback = value.themes.find((t) => t.id === value.default_id && t.kind === "default") ?? value.themes.find((t) => t.kind === "default") ?? DEFAULT_HERO_THEMES.themes[0];
  if (value.mode === "standard") return fallback;
  if (value.mode === "campaign") {
    const chosen = value.themes.find((t) => t.id === value.active_id && t.enabled);
    if (chosen) return chosen;
  }
  const live = value.themes.filter((t) => isThemeLive(t, today));
  return (
    live.find((t) => t.kind === "festival") ??
    live.find((t) => t.kind === "season") ??
    value.themes.find((t) => t.id === value.default_id && t.kind === "default") ??
    value.themes.find((t) => t.kind === "default") ??
    DEFAULT_HERO_THEMES.themes[0]
  );
}

/** The decoration pack the whole store wears for this theme (STANDARD / default: none). */
export function resolveDecor(t: Pick<HeroTheme, "id" | "name" | "kind" | "costume" | "decor">): Exclude<Decor, "auto"> {
  if (t.kind === "default") return t.decor && LIGHT_DECORS.includes(t.decor) ? (t.decor as Exclude<Decor, "auto">) : "none";
  if (t.decor && t.decor !== "auto") return t.decor;
  const text = `${t.id} ${t.name}`.toLowerCase();
  if (t.costume === "santa" || /christmas|xmas/.test(text)) return "christmas";
  return "none";
}

/** CSS selector for the product cards that wear the festive look (null = none). */
export function decorCardSelector(c: DecorCards = DEFAULT_DECOR_CARDS): string | null {
  const skip = (c.exclude_slugs ?? []).map((x) => `:not([data-cats~="${x}"])`).join("");
  const sel =
    c.scope === "all"
      ? [`[data-kd-card]${skip}`]
      : c.scope === "categories"
        ? c.category_slugs.map((x) => `[data-kd-card][data-cats~="${x}"]${skip}`)
        : c.product_ids.map((x) => `[data-kd-card][data-pid="${x}"]`);
  return sel.length ? sel.join(",") : null;
}

/** Today in India (YYYY-MM-DD). */
export const todayInIndia = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

// ---------------------------------------------------------------- Characters

export const RELATIONSHIPS = ["Son", "Daughter", "Father", "Mother", "Brother", "Sister", "Other"] as const;
export const HAIR_STYLES = ["curly", "short", "long", "bun", "pigtails", "bald"] as const;
export const OUTFITS = ["hoodie", "dress", "shirt"] as const;
export const ACCESSORIES = ["none", "crown-cap", "bow", "glasses", "crown"] as const;
export const SKIN_TONES = ["#f6d3b3", "#e8b98f", "#c98e62", "#a86b45", "#7a4a2c"] as const;
export const HAIR_COLOURS = ["#2b1b12", "#5a3825", "#8a5a2b", "#c58b3c", "#1a1a1a"] as const;

export const characterLook = z.object({
  skin: hex,
  hair: z.enum(HAIR_STYLES),
  hair_colour: hex,
  outfit: z.enum(OUTFITS),
  outfit_colour: hex,
  accessory: z.enum(ACCESSORIES),
});

export const customerCharacter = z.object({
  id: z.string().regex(/^[a-z0-9]{6,20}$/),
  name: z.string().trim().min(1, "Enter a name.").max(20, "Use at most 20 characters."),
  relationship: z.enum(RELATIONSHIPS),
  look: characterLook,
});

export const MAX_CHARACTERS = 3;
export const customerCharacters = z.array(customerCharacter).max(MAX_CHARACTERS, `You can create up to ${MAX_CHARACTERS} characters.`);

export type CharacterLook = z.infer<typeof characterLook>;
export type CustomerCharacter = z.infer<typeof customerCharacter>;

/** Official mascots: drawn from the same fixed looks everywhere, so they always look the same. */
export const KING: CustomerCharacter = {
  id: "kingofficial",
  name: "King",
  relationship: "Son",
  look: { skin: "#f1c9a5", hair: "curly", hair_colour: "#5a3825", outfit: "hoodie", outfit_colour: "#4b0082", accessory: "crown-cap" },
};
export const MIA: CustomerCharacter = {
  id: "miaofficial",
  name: "Mia",
  relationship: "Daughter",
  look: { skin: "#f1c9a5", hair: "curly", hair_colour: "#5a3825", outfit: "dress", outfit_colour: "#7b3fb5", accessory: "bow" },
};

/** Size of a character by relationship: parents are taller, Mia-style little ones smaller. */
export function characterSize(c: CustomerCharacter): "adult" | "kid" | "toddler" {
  if (c.id === MIA.id) return "toddler";
  return c.relationship === "Father" || c.relationship === "Mother" ? "adult" : "kid";
}

/** Reads characters saved in the user's account metadata (ignores anything invalid). */
export function charactersFromMetadata(meta: unknown): CustomerCharacter[] {
  const raw = (meta as { characters?: unknown } | null)?.characters;
  const parsed = customerCharacters.safeParse(raw ?? []);
  return parsed.success ? parsed.data : [];
}
