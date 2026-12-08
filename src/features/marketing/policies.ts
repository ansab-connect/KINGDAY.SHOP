import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { emptyPolicies, parsePolicies, POLICIES_SETTING, POLICIES_TAG, type Policies } from "@/features/marketing/policies-config";
import { isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";

/** Store policies (cached; refreshed the moment an admin saves them). */
export async function getPolicies(): Promise<Policies> {
  "use cache";
  cacheTag(POLICIES_TAG);
  cacheLife("days");
  if (!isSupabaseConfigured) return emptyPolicies();
  try {
    const { data } = await createPublicClient().from("store_settings").select("value").eq("key", POLICIES_SETTING).maybeSingle();
    return parsePolicies((data as { value?: unknown } | null)?.value);
  } catch {
    return emptyPolicies();
  }
}
