import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { FileText } from "lucide-react";
import { BfPage } from "@/components/best-fit/ui";
import { CancelGstInvoiceButton, DeleteLastGstInvoiceButton, ReviseGstInvoiceButton } from "@/components/admin/billing/gst-invoice-buttons";
import { GstInvoiceEditor, type EditorDraft } from "@/components/admin/billing/gst-invoice-editor";
import { toShipTo } from "@/features/billing/gst-invoice";
import { canManageGst, GST_INVOICE_COLS, type GstInvoiceRow, getGstPurchasePicks } from "@/features/billing/gst-invoice-data";
import { getBillingSettings } from "@/features/billing/settings";
import { formatDate, formatPaise } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "GST bill" };

type EditorBuyer = EditorDraft["buyer"];

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data }, settings, allowed, picks] = await Promise.all([
    supabase.from("gst_invoices").select(`${GST_INVOICE_COLS}, orders(order_number)`).eq("id", id).maybeSingle(),
    getBillingSettings(true),
    canManageGst(),
    getGstPurchasePicks(),
  ]);
  if (!data) notFound();
  const inv = data as unknown as GstInvoiceRow & { orders: { order_number: string } | null };
  const s = settings.gstSeller;
  const sellerReady = Boolean(s.legal_name.trim() && s.address.trim() && s.gstin.trim());
  const n = settings.numbering;
  const nextNumber = n ? `${n.prefix}${String(n.next_value).padStart(n.pad, "0")}` : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${inv.status === "issued" ? "bg-success-soft text-success" : inv.status === "cancelled" ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning"}`}>{inv.status === "draft" ? "Draft" : inv.status === "issued" ? "Issued" : "Cancelled"}</span>
        {inv.orders ? <Link href={`/admin/orders/${inv.order_id}#gst`} className="font-mono text-royal">Order {inv.orders.order_number}</Link> : <span className="text-muted-foreground">Direct GST bill (no website order)</span>}
        <a href={`/admin/gst-invoices/${inv.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border bg-white px-3 text-xs font-semibold text-deep"><FileText className="size-4" /> {inv.status === "draft" ? "Preview PDF" : "Print / PDF"}</a>
        {inv.status === "issued" && allowed ? <><ReviseGstInvoiceButton id={inv.id} number={inv.invoice_number ?? ""} /><CancelGstInvoiceButton id={inv.id} number={inv.invoice_number ?? ""} /></> : null}
        {inv.status !== "draft" && allowed ? <DeleteLastGstInvoiceButton id={inv.id} number={inv.invoice_number ?? ""} /> : null}
      </div>
      {!sellerReady && inv.status === "draft" ? (
        <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">Fill MOTHERBITS legal name, address and GSTIN in Settings → Billing &amp; legal details before issuing.</p>
      ) : null}
      {inv.status === "draft" && allowed ? (
        <GstInvoiceEditor
          key={inv.id}
          sellerReady={sellerReady}
          nextNumber={nextNumber}
          afterDelete="/admin/accounts/gst-invoices?tab=draft"
          picks={picks}
          initial={{
            id: inv.id,
            invoice_date: inv.invoice_date ?? "",
            tax_type: inv.tax_type,
            place_of_supply: inv.place_of_supply ?? "",
            prices_include_gst: inv.prices_include_gst,
            buyer: { ...{ name: "", phone: "", email: "", gstin: "", address: "", state: "" }, ...(inv.buyer as Partial<EditorBuyer>) },
            lines: (inv.lines ?? []).map((l) => ({ name: l.name, hsn: l.hsn ?? "", qty: Number(l.qty), unit_price: Number(l.unit_price), discount: Number(l.discount ?? 0), rate: Number(l.rate) })),
            charges: inv.charges ?? [],
            notes: inv.notes ?? "",
            ship_to: toShipTo(inv.ship_to),
          }}
        />
      ) : (
        <div className="rounded-xl border bg-white p-4 text-sm">
          <p className="font-mono text-lg font-semibold text-deep">{inv.invoice_number ?? "Draft"}</p>
          <p className="text-muted-foreground">{inv.invoice_date ? formatDate(new Date(`${inv.invoice_date}T00:00:00`)) : ""} · {inv.buyer?.name} {inv.buyer?.gstin ? `· ${inv.buyer.gstin}` : ""}</p>
          <p className="mt-2">Taxable {formatPaise(inv.taxable_total)} · GST {formatPaise(inv.cgst_total + inv.sgst_total + inv.igst_total)} · <b>Total {formatPaise(inv.grand_total)}</b></p>
          {inv.cancel_reason ? <p className="mt-2 text-danger">Cancelled: {inv.cancel_reason}</p> : null}
          {inv.status === "draft" ? <p className="mt-2 text-muted-foreground">Only Accounts or order editors can edit drafts.</p> : null}
        </div>
      )}
    </div>
  );
}

export default function GstBillPage(props: { params: Promise<{ id: string }> }) {
  return (
    <BfPage title="GST bill" description="MOTHERBITS TECHNOLOGIES LLP tax invoice. Drafts stay out of GST Returns until issued." module="accounts" actions={<Link href="/admin/accounts/gst-invoices" className="inline-flex h-10 items-center rounded-lg border bg-white px-4 text-sm font-semibold text-deep">All GST bills</Link>}>
      <Content {...props} />
    </BfPage>
  );
}
