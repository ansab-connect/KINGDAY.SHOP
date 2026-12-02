import { z } from "zod";

/**
 * BEST FIT public website: settings shared by the admin editor (browser) and the server.
 * Statistics live in store_settings 'best_fit.stats' (public). A stat is either typed in
 * ("manual", may be flagged demo) or counted from the database ("auto").
 */
export const BEST_FIT_SITE_TAG = "best-fit-site";
export const STATS_SETTING = "best_fit.stats";

/** Stats the server can count from real records. */
export const AUTO_SOURCES = {
  services_completed: "Completed service bookings",
  customers_served: "Customers with a completed service",
  service_centres: "Active service centres",
  technicians: "Technicians with a BEST FIT profile",
} as const;
export type AutoSource = keyof typeof AUTO_SOURCES;

export const statItem = z.object({
  key: z.string().trim().regex(/^[a-z0-9_]{2,40}$/, "Key: small letters, numbers and _ only."),
  label: z.string().trim().min(2, "Give the statistic a label.").max(40),
  value: z.coerce.number().min(0).max(100_000_000),
  suffix: z.string().trim().max(4).default(""),
  source: z.enum(["manual", "auto"]).default("manual"),
  demo: z.boolean().default(false),
  enabled: z.boolean().default(true),
});
export const statsSchema = z.object({
  note: z.string().trim().max(80).default("Illustrative figures"),
  items: z.array(statItem).max(12),
});
export type StatItem = z.infer<typeof statItem>;
export type Stats = z.infer<typeof statsSchema>;

export const defaultStats = (): Stats => ({
  note: "Illustrative figures",
  items: [
    { key: "services_completed", label: "Services completed", value: 0, suffix: "+", source: "auto", demo: false, enabled: true },
    { key: "service_centres", label: "Service centres", value: 1, suffix: "", source: "auto", demo: false, enabled: true },
  ],
});

export function parseStats(v: unknown): Stats {
  const r = statsSchema.safeParse(v);
  return r.success ? r.data : defaultStats();
}

/** A stat can be counted automatically only when its key is one the server knows. */
export const isAutoKey = (k: string): k is AutoSource => k in AUTO_SOURCES;
