import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { delhiveryConfig } from "./delhivery";

export type Pickup = { name: string; pin: string; city: string; address: string };

/** Pickup locations registered with Delhivery; the env default (DELHIVERY_PICKUP_LOCATION) first. */
export async function listPickups(): Promise<Pickup[]> {
  const def = delhiveryConfig().pickupLocation;
  let rows: Pickup[] = [];
  try {
    const { data } = await createAdminClient().from("delhivery_pickups").select("name, pin, city, address").order("created_at");
    rows = (data as Pickup[] | null) ?? [];
  } catch {
    rows = [];
  }
  const envPin = (process.env.DELHIVERY_PICKUP_PIN ?? "").trim();
  if (def && !rows.some((r) => r.name === def)) rows.unshift({ name: def, pin: envPin, city: "", address: "" });
  return rows.sort((a, b) => Number(b.name === def) - Number(a.name === def));
}

export async function findPickup(name: string): Promise<Pickup | null> {
  return (await listPickups()).find((p) => p.name === name) ?? null;
}
