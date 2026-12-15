import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { strToU8, zipSync } from "fflate";
import { getCurrentUser } from "@/features/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Full backup: one ZIP with a CSV (opens in Excel) for every table — sales,
 * orders, invoices, service, customers, purchases, expenses, stock and settings.
 * Super Admin only; read with the Super Admin's own database session.
 */
// Every business table (login codes / reset tokens / push keys left out on purpose).
const TABLES = [
  "addresses", "affiliate_commissions", "affiliate_rates", "affiliate_visits", "affiliates", "ai_knowledge",
  "ai_knowledge_versions", "ai_logs", "ai_modules", "ai_usage_daily", "audit_logs", "bicycle_fits", "bill_advances",
  "bill_items", "bill_payments", "bills", "brands", "cart_items", "categories", "commission_allocations",
  "commission_rule_shares", "commission_rules", "coupon_usage", "coupons", "expenses", "gst_invoices",
  "inspection_pre_invoices", "inspection_slabs", "inventory", "money_accounts", "money_txns", "notifications",
  "order_items", "order_status_history", "orders", "payments", "payroll_runs", "payslips", "product_attributes",
  "product_bicycle_fits", "product_categories", "product_images", "product_variants", "products", "profiles",
  "purchase_bill_items", "purchase_bills", "purchase_order_items", "purchase_orders", "reviews", "role_permissions",
  "route_plans", "salary_structures", "service_bookings", "service_cart_items", "service_categories",
  "service_centre_staff", "service_centres", "service_charge_settings", "service_distance_history",
  "service_inspections", "service_invoice_history", "service_invoice_items", "service_invoices", "service_items",
  "service_job_events", "service_modes", "service_options", "service_payments", "service_reclaims",
  "service_replaced_items", "service_types", "shipments", "spare_part_costs", "spare_part_movements", "spare_parts",
  "staff_categories", "staff_documents", "staff_personal", "staff_profiles", "staff_tasks", "staff_wallet_ledger",
  "stock_movements", "store_settings", "suppliers", "technician_group_members", "technician_groups",
  "technician_invoices", "technician_payment_slabs", "technician_settings", "user_permissions", "user_roles",
  "variant_costs", "variant_option_types", "wa_contacts", "wa_jobs", "wa_messages", "wa_orders", "wa_templates",
  "warranties", "warranty_brands", "warranty_categories", "wishlist_items", "wishlists", "work_orders",
];

const cell = (v: unknown) => {
  const s = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Weekly PC backup: Bearer token whose SHA-256 is saved in store_settings "backup.token_hash" (raw token only on the PC). */
async function tokenOk(req: Request): Promise<boolean> {
  const raw = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (raw.length < 32) return false;
  const { data } = await createAdminClient().from("store_settings").select("value").eq("key", "backup.token_hash").maybeSingle();
  const want = (data as { value?: unknown } | null)?.value;
  if (typeof want !== "string" || want.length !== 64) return false;
  const got = createHash("sha256").update(raw).digest("hex");
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export async function GET(req: Request) {
  let supabase;
  if (req.headers.get("authorization")) {
    if (!(await tokenOk(req))) return new NextResponse("Invalid backup token", { status: 401 });
    supabase = createAdminClient();
  } else {
    const me = await getCurrentUser();
    if (!me) return new NextResponse("Sign in", { status: 401 });
    if (!me.roles.includes("super_admin")) return new NextResponse("Super Admin only", { status: 403 });
    supabase = await createClient();
  }
  const files: Record<string, Uint8Array> = {};
  const summary: string[] = [`KING DAY backup ${new Date().toISOString()}`, ""];
  for (const table of TABLES) {
    const rows: Record<string, unknown>[] = [];
    let failed = false;
    for (let from = 0; from < 200000; from += 1000) {
      const { data, error } = await supabase.from(table).select("*").range(from, from + 999);
      if (error) { failed = true; break; }
      rows.push(...((data ?? []) as Record<string, unknown>[]));
      if (!data || data.length < 1000) break;
    }
    if (failed) { summary.push(`${table}: skipped (not available)`); continue; }
    const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
    // BOM so Excel reads Malayalam / ₹ correctly.
    files[`${table}.csv`] = strToU8("﻿" + [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\r\n"));
    summary.push(`${table}: ${rows.length} rows`);
  }
  files["README.txt"] = strToU8(summary.join("\r\n"));
  const zip = zipSync(files, { level: 6 });
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(Buffer.from(zip), {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="kingday-backup-${day}.zip"`, "cache-control": "no-store" },
  });
}
