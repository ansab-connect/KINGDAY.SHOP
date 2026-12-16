import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

let last = 0;

/**
 * Unpaid online orders and COD orders whose advance wasn't paid within 30 minutes become
 * "Cancelled" (stock released) as soon as an orders page opens, not only at the daily cron.
 * Runs at most once a minute per server instance; failures are ignored.
 */
export async function expireUnpaidOrders() {
  if (Date.now() - last < 60_000 || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  last = Date.now();
  try {
    await createAdminClient().rpc("expire_unpaid_orders");
  } catch {
    /* the daily cron still runs */
  }
}
