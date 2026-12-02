import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { BEST_FIT_SITE_TAG, isAutoKey, parseStats, STATS_SETTING, type StatItem, type Stats } from "@/features/best-fit/site-config";
import { getCompany } from "@/features/company";
import { displayWa } from "@/features/company-shared";
import { isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";

export type Centre = {
  id: string;
  name: string;
  address: string;
  town: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  maps_url: string | null;
  working_hours: string | null;
  latitude: number | null;
  longitude: number | null;
};

/** Active service centres (the KING DAY Calicut showroom for now). Works before update 0057. */
export async function getServiceCentres(): Promise<Centre[]> {
  "use cache";
  cacheTag(BEST_FIT_SITE_TAG);
  cacheLife("hours");
  if (!isSupabaseConfigured) return [];
  try {
    const sb = createPublicClient();
    const full = await sb.from("service_centres").select("id, name, address, town, phone, whatsapp, email, maps_url, working_hours, latitude, longitude").eq("is_active", true).order("sort_order");
    if (!full.error) return (full.data ?? []) as Centre[];
    const basic = await sb.from("service_centres").select("id, name, address, town, phone, email, working_hours, latitude, longitude").eq("is_active", true).order("sort_order");
    return ((basic.data ?? []) as Omit<Centre, "whatsapp" | "maps_url">[]).map((c) => ({ ...c, whatsapp: null, maps_url: null }));
  } catch {
    return [];
  }
}

/** Google Maps directions link for a centre (its own link, else built from coordinates / address). */
export function directionsUrl(c: Centre): string {
  if (c.maps_url) return c.maps_url;
  const dest = c.latitude != null && c.longitude != null ? `${c.latitude},${c.longitude}` : c.address;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}
export function mapEmbedUrl(c: Centre): string {
  const q = c.latitude != null && c.longitude != null ? `${c.latitude},${c.longitude}` : `${c.name}, ${c.address}`;
  return `https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed`;
}

export type BestFitContact = { phone: string; phoneHref: string; whatsapp: string; whatsappDisplay: string; email: string; hours: string };

/** BEST FIT contact = the official centre's phone / WhatsApp, else the company contact. */
export async function getBestFitContact(): Promise<BestFitContact> {
  const [centres, company] = await Promise.all([getServiceCentres(), getCompany()]);
  const c = centres[0];
  const phone = c?.phone?.trim() || company.phone;
  const wa = (c?.whatsapp || company.whatsapp || "").replace(/\D/g, "");
  return {
    phone,
    phoneHref: `tel:${phone.replace(/[^\d+]/g, "")}`,
    whatsapp: wa,
    whatsappDisplay: wa ? displayWa(wa) : "",
    email: c?.email?.trim() || company.email,
    hours: c?.working_hours?.trim() || company.hours,
  };
}

/** Counts for "auto" statistics (service key, server only; only the totals leave this function). */
async function autoCounts(): Promise<Partial<Record<string, number>>> {
  const out: Partial<Record<string, number>> = {};
  try {
    out.service_centres = (await getServiceCentres()).length;
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const admin = createAdminClient();
    const done = ["completed", "ready_for_delivery", "invoiced"];
    const [{ count: services }, { data: customers }, { count: techs }] = await Promise.all([
      admin.from("service_bookings").select("id", { count: "exact", head: true }).in("status", done),
      admin.from("service_bookings").select("customer_id").in("status", done).limit(20000),
      admin.from("technician_settings").select("user_id", { count: "exact", head: true }),
    ]);
    if (services != null) out.services_completed = services;
    if (customers) out.customers_served = new Set((customers as { customer_id: string | null }[]).map((r) => r.customer_id).filter(Boolean)).size;
    if (techs != null) out.technicians = techs;
  } catch {
    /* keep the typed-in values */
  }
  return out;
}

export type PublicStat = StatItem & { shown: number };

/** Statistics for the public site: enabled ones, with "auto" values counted from records. */
export async function getBestFitStats(): Promise<{ note: string; items: PublicStat[]; hasDemo: boolean }> {
  "use cache";
  cacheTag(BEST_FIT_SITE_TAG);
  cacheLife("hours");
  let stats: Stats = parseStats(null);
  if (isSupabaseConfigured) {
    try {
      const { data } = await createPublicClient().from("store_settings").select("value").eq("key", STATS_SETTING).maybeSingle();
      if (data) stats = parseStats((data as { value: unknown }).value);
    } catch {
      /* defaults */
    }
  }
  const needsAuto = stats.items.some((i) => i.enabled && i.source === "auto");
  const counts = needsAuto ? await autoCounts() : {};
  const items = stats.items
    .filter((i) => i.enabled)
    .map((i) => ({ ...i, shown: i.source === "auto" && isAutoKey(i.key) && counts[i.key] != null ? counts[i.key]! : i.value }));
  return { note: stats.note, items, hasDemo: items.some((i) => i.demo && i.source === "manual") };
}
