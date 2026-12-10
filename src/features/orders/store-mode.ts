import "server-only";
import { cookies } from "next/headers";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Counter QR "store mode": a walk-in customer scans the QR at the shop and orders on
 * the website. The QR link carries the store key; /store checks it and keeps it in an
 * httpOnly cookie for a few hours. Orders placed then are store orders: no ₹199 COD
 * advance, no Meta Pixel events. The database checks the key again when the order is placed.
 */
export const STORE_COOKIE = "kd_store";
/** Readable by the browser: only switches the Meta Pixel off. Grants nothing. */
export const STORE_UI_COOKIE = "kd_store_ui";
export const STORE_MODE_HOURS = 6;
const KEY_SETTING = "checkout.store_key";

export async function getStoreKey(): Promise<string | null> {
  try {
    const { data } = await createAdminClient().from("store_settings").select("value").eq("key", KEY_SETTING).maybeSingle();
    const v = (data as { value: unknown } | null)?.value;
    return typeof v === "string" && v.length >= 16 ? v : null;
  } catch {
    return null;
  }
}

export function sameKey(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** The store key from this browser's cookie, if it is still the current one. */
export async function activeStoreKey(): Promise<string | null> {
  const typed = (await cookies()).get(STORE_COOKIE)?.value;
  if (!typed) return null;
  const key = await getStoreKey();
  return key && sameKey(typed, key) ? typed : null;
}

/** QR link for the counter (absolute URL). */
export function storeLink(siteUrl: string, key: string) {
  return `${siteUrl.replace(/\/$/, "")}/store?k=${encodeURIComponent(key)}`;
}
