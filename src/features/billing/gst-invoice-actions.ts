"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { canManageGst, draftFromOrder, draftRow } from "@/features/billing/gst-invoice-data";
import { getBillingSettings } from "@/features/billing/settings";
import { createClient } from "@/lib/supabase/server";

type Result = { ok: boolean; message: string; id?: string };
const NO = { ok: false, message: "Only Accounts or order editors can prepare GST invoices." };
const clean = (m: string) => m.replace(/^.*?: /, "");

/** Start a draft GST invoice for an order, filled from the order and the buyer's billing details. */
export async function createGstDraftAction(orderId: string): Promise<Result> {
  if (!z.uuid().safeParse(orderId).success) return { ok: false, message: "Unknown order." };
  if (!(await canManageGst())) return NO;
  const { gstSeller } = await getBillingSettings();
  const d = await draftFromOrder(orderId, gstSeller.state);
  if (!d) return { ok: false, message: "Order not found." };
  const r = draftRow({ ...d, invoice_date: "", notes: "" });
  if ("error" in r) return { ok: false, message: r.error ?? "Couldn't prepare the draft." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("gst_invoices").insert({ order_id: orderId, ...r.row, ship_to: d.ship_to }).select("id").single();
  if (error) return { ok: false, message: /duplicate/.test(error.message) ? "This order already has a GST invoice. Cancel it first to make a new one." : clean(error.message) };
  refresh();
  return { ok: true, message: "Draft created. Check it, then Issue to give it a number.", id: (data as { id: string }).id };
}

/**
 * GST section → "New GST bill": a blank draft not tied to any website order (counter or
 * phone sale). Same MBT KD numbering, same issue / cancel rules as order invoices.
 */
export async function createDirectGstDraftAction(): Promise<Result> {
  if (!(await canManageGst())) return NO;
  const { gstSeller } = await getBillingSettings();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("gst_invoices")
    .insert({ order_id: null, tax_type: "intra", place_of_supply: gstSeller.state || null, prices_include_gst: true, buyer: {}, lines: [], charges: [] })
    .select("id")
    .single();
  if (error) return { ok: false, message: /null value in column "order_id"/.test(error.message) ? "Direct GST bills need database update 0056." : clean(error.message) };
  return { ok: true, message: "Draft created.", id: (data as { id: string }).id };
}

export async function saveGstDraftAction(id: string, input: unknown): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Unknown invoice." };
  if (!(await canManageGst())) return NO;
  const r = draftRow(input);
  if ("error" in r) return { ok: false, message: r.error ?? "Please check the invoice." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("gst_invoices").update(r.row).eq("id", id).eq("status", "draft").select("id");
  if (error) return { ok: false, message: clean(error.message) };
  if (!data?.length) return { ok: false, message: "Only drafts can be edited." };
  refresh();
  return { ok: true, message: "Draft saved. It is not in GST Returns until you issue it." };
}

/** Save the latest edits, then issue: the database gives the next MBT KD number (no gaps, no duplicates). */
export async function issueGstInvoiceAction(id: string, input: unknown): Promise<Result> {
  const saved = await saveGstDraftAction(id, input);
  if (!saved.ok) return saved;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("issue_gst_invoice", { p_id: id });
  if (error) return { ok: false, message: clean(error.message) };
  refresh();
  return { ok: true, message: `Issued as ${String(data)}. It now counts in GST Returns.` };
}

export async function cancelGstInvoiceAction(id: string, reason: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Unknown invoice." };
  if (!(await canManageGst())) return NO;
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_gst_invoice", { p_id: id, p_reason: reason });
  if (error) return { ok: false, message: clean(error.message) };
  refresh();
  return { ok: true, message: "Invoice cancelled. It stays on record (marked cancelled) and is left out of GST Returns." };
}

export async function deleteGstDraftAction(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Unknown invoice." };
  if (!(await canManageGst())) return NO;
  const supabase = await createClient();
  const { data, error } = await supabase.from("gst_invoices").delete().eq("id", id).eq("status", "draft").select("id");
  if (error) return { ok: false, message: clean(error.message) };
  if (!data?.length) return { ok: false, message: "Only drafts can be deleted." };
  refresh();
  return { ok: true, message: "Draft deleted." };
}
