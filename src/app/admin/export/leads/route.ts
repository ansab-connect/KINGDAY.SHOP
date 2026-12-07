import { NextResponse } from "next/server";
import { can, getCurrentUser } from "@/features/auth/session";
import { getAllProducts } from "@/features/catalog/queries";
import { STAGE_LABEL, STAGES, type Stage } from "@/features/wa/settings";
import { billedByPhone, phoneKey } from "@/features/wa/billed";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * WhatsApp leads export: Excel (.xlsx) or CSV. Filters: stage (all / hot / interested / ready /
 * converted / lost …), segment (repeat), product (product-wise), from/to (date-wise), q.
 * Runs as the signed-in user (RLS) and needs the "whatsapp → export" permission.
 */
export async function GET(req: Request) {
  const me = await getCurrentUser();
  if (!me) return new NextResponse("Sign in", { status: 401 });
  if (!can(me, "whatsapp", "export")) return new NextResponse("Not allowed", { status: 403 });
  const sp = new URL(req.url).searchParams;
  const stage = sp.get("stage");
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(sp.get(k) ?? "") ? sp.get(k)! : null);
  const product = sp.get("product")?.replace(/[^0-9a-f-]/gi, "") || null;
  const supabase = await createClient();
  let q = supabase
    .from("wa_contacts")
    .select("wa_id, name, profile_name, location, stage, score, intent, language, interests, questions, summary, first_contact_at, last_contact_at, message_count, visit_count, opted_in, follow_up_at, sale_amount, converted_at, lost_reason, ai_mode");
  if (stage && (STAGES as readonly string[]).includes(stage)) q = q.eq("stage", stage);
  if (sp.get("segment") === "repeat") q = q.gt("visit_count", 1);
  if (date("from")) q = q.gte("first_contact_at", date("from")!);
  if (date("to")) q = q.lte("first_contact_at", `${date("to")}T23:59:59.999`);
  if (product) q = q.not(`interests->${product}`, "is", null);
  const { data, error } = await q.order("last_contact_at", { ascending: false }).limit(20000);
  if (error) return new NextResponse("Not allowed", { status: 403 });

  const names = new Map((await getAllProducts()).map((p) => [p.id, p.name]));
  // Billed products next to each customer (shop bills + website orders + WhatsApp UPI orders, matched by phone).
  const billed = await billedByPhone(createAdminClient());
  type Row = { wa_id: string; name: string | null; profile_name: string | null; location: string | null; stage: Stage; score: number; intent: string | null; language: string; interests: Record<string, { price: number; name?: string }>; questions: string[]; summary: string | null; first_contact_at: string; last_contact_at: string; message_count: number; visit_count: number; opted_in: boolean; follow_up_at: string | null; sale_amount: number | null; converted_at: string | null; lost_reason: string | null; ai_mode: string };
  const header = ["Customer name", "WhatsApp number", "Location", "Billed products", "Billed total (₹)", "Last bill", "Lead category", "Lead score", "Interested products", "Product prices (₹)", "Purchase intent", "Questions", "Conversation summary", "First contact", "Last contact", "Total messages", "Visits", "Language", "Opted in", "Follow-up", "Sale amount (₹)", "Converted on", "Lost reason", "Reply mode"];
  const rows = ((data ?? []) as Row[]).map((r) => {
    const ints = Object.entries(r.interests ?? {});
    const bill = billed.get(phoneKey(r.wa_id));
    return [
      r.name ?? r.profile_name ?? "",
      `+${r.wa_id}`,
      r.location ?? "",
      bill?.products.join("; ") ?? "",
      bill ? bill.total / 100 : "",
      bill?.last.slice(0, 10) ?? "",
      STAGE_LABEL[r.stage],
      r.score,
      ints.map(([id, v]) => names.get(id) ?? v.name ?? "").join("; "),
      ints.map(([, v]) => Math.round(v.price / 100)).join("; "),
      r.intent ?? "",
      (r.questions ?? []).join(" | "),
      r.summary ?? "",
      r.first_contact_at.slice(0, 16).replace("T", " "),
      r.last_contact_at.slice(0, 16).replace("T", " "),
      r.message_count,
      r.visit_count,
      r.language,
      r.opted_in ? "yes" : "no (STOP)",
      r.follow_up_at?.slice(0, 16).replace("T", " ") ?? "",
      r.sale_amount != null ? r.sale_amount / 100 : "",
      r.converted_at?.slice(0, 10) ?? "",
      r.lost_reason ?? "",
      r.ai_mode,
    ];
  });
  const label = `whatsapp-leads-${stage ?? sp.get("segment") ?? "all"}${product ? "-product" : ""}-${new Date().toISOString().slice(0, 10)}`;

  if (sp.get("format") === "csv") {
    const cell = (v: unknown) => {
      const s = v == null ? "" : String(v);
      // Neutralise spreadsheet formulas typed by customers.
      const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const csv = "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\n");
    return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${label}.csv"`, "cache-control": "no-store" } });
  }
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Leads");
  ws.addRow(header).font = { bold: true };
  for (const r of rows) ws.addRow(r.map((v) => (typeof v === "string" && /^[=+\-@]/.test(v) ? `'${v}` : v)));
  ws.columns.forEach((c, i) => (c.width = [22, 16, 18, 40, 14, 12, 16, 10, 36, 16, 16, 40, 50][i] ?? 14));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
    headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${label}.xlsx"`, "cache-control": "no-store" },
  });
}
