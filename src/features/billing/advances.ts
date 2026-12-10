import "server-only";
import { createClient } from "@/lib/supabase/server";

export type AdvanceRow = {
  id: string;
  advance_number: string;
  customer_id: string;
  customer_code: string | null;
  customer_name: string;
  customer_phone: string | null;
  amount: number;
  method: string;
  note: string | null;
  status: "open" | "used" | "cancelled";
  bill_id: string | null;
  cancel_reason: string | null;
  created_at: string;
  bill: { bill_number: string } | null;
};

export async function listAdvances(status: "open" | "used" | "cancelled"): Promise<AdvanceRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bill_advances")
    .select("*, bill:bills(bill_number)")
    .eq("status", status)
    .order("created_at", { ascending: status !== "open" ? false : true })
    .limit(300);
  if (error) return [];
  return (data ?? []) as AdvanceRow[];
}

/** Open advances waiting for their sale bill (dashboard reminder). */
export async function openAdvanceSummary(): Promise<{ count: number; total: number; top: AdvanceRow[] }> {
  const rows = await listAdvances("open");
  return { count: rows.length, total: rows.reduce((s, r) => s + r.amount, 0), top: rows.slice(0, 5) };
}
