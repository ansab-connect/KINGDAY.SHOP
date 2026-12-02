import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PrintButton } from "@/components/admin/print-button";
import { Skeleton } from "@/components/ui/skeleton";
import { can, getCurrentUser } from "@/features/auth/session";
import { amountInWords } from "@/features/billing/gst-invoice";
import { addressText, GST_INVOICE_COLS, type GstInvoiceRow } from "@/features/billing/gst-invoice-data";
import { getBillingSettings } from "@/features/billing/settings";
import { formatDate, formatPaise } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "GST Tax Invoice", robots: { index: false, follow: false } };

/**
 * A4 GST tax invoice (MOTHERBITS TECHNOLOGIES LLP). Staff with Accounts or order-edit access only.
 * Issued invoices print their own snapshot (seller, buyer, lines); drafts print as "DRAFT" with the
 * current legal details and no number.
 */
async function Invoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const me = await getCurrentUser();
  if (!me || !(can(me, "accounts", "view") || can(me, "orders", "edit"))) notFound();
  const supabase = await createClient();
  const { data } = await supabase.from("gst_invoices").select(`${GST_INVOICE_COLS}, orders(order_number, placed_at)`).eq("id", id).maybeSingle();
  if (!data) notFound();
  const inv = data as unknown as GstInvoiceRow & { orders: { order_number: string; placed_at: string } | null };
  const seller = inv.seller ?? (await getBillingSettings()).gstSeller;
  const intra = inv.tax_type === "intra";
  const draft = inv.status === "draft";
  const ship = inv.ship_to ? addressText(inv.ship_to) : "";

  return (
    <div className="mx-auto max-w-[210mm] px-4 py-8 print:max-w-none print:p-0">
      <style>{`@page { size: A4 portrait; margin: 12mm; } @media print { html, body { background: #fff; } }`}</style>
      <div className="mb-4 flex justify-end print:hidden"><PrintButton /></div>
      <article className="relative min-h-[297mm] bg-white p-[12mm] text-[12px] leading-snug text-[#1A0F2E] shadow-card print:min-h-0 print:p-0 print:shadow-none">
        {draft || inv.status === "cancelled" ? (
          <p aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center text-[90px] font-black tracking-widest text-red-500/10 uppercase -rotate-12">{draft ? "Draft" : "Cancelled"}</p>
        ) : null}
        <header className="flex items-start justify-between gap-6 border-b-2 border-[#4B0082] pb-4">
          <div className="max-w-[60%]">
            <p className="text-lg font-bold">{seller.legal_name || "—"}</p>
            {seller.address ? <p className="text-[11px] whitespace-pre-line text-neutral-700">{seller.address}</p> : null}
            {seller.phone || seller.email ? <p className="text-[11px] text-neutral-700">{[seller.phone && `Phone: ${seller.phone}`, seller.email].filter(Boolean).join(" · ")}</p> : null}
            {seller.gstin ? <p className="text-[11px] font-semibold">GSTIN: {seller.gstin}</p> : null}
            {seller.pan ? <p className="text-[11px]">PAN: {seller.pan}</p> : null}
          </div>
          <div className="text-right">
            <p className="text-xl font-bold tracking-wide text-[#4B0082] uppercase">Tax Invoice</p>
            <table className="mt-2 ml-auto text-[11px]">
              <tbody>
                <tr><td className="pr-3 text-neutral-600">Invoice no.</td><td className="font-mono font-semibold">{inv.invoice_number ?? "DRAFT (no number yet)"}</td></tr>
                <tr><td className="pr-3 text-neutral-600">Invoice date</td><td>{inv.invoice_date ? formatDate(new Date(`${inv.invoice_date}T00:00:00`)) : "On issue"}</td></tr>
                <tr><td className="pr-3 text-neutral-600">Place of supply</td><td>{inv.place_of_supply || "—"}</td></tr>
                {inv.orders ? <tr><td className="pr-3 text-neutral-600">Order no.</td><td className="font-mono">{inv.orders.order_number}</td></tr> : null}
              </tbody>
            </table>
          </div>
        </header>

        <section className="grid grid-cols-2 border-b">
          <div className="border-r py-3 pr-4">
            <p className="text-[10px] font-bold tracking-wider text-[#4B0082] uppercase">Bill to</p>
            <p className="mt-1 font-semibold">{inv.buyer?.name}</p>
            {inv.buyer?.address ? <p className="whitespace-pre-line">{inv.buyer.address}</p> : null}
            {inv.buyer?.phone ? <p>Phone: {inv.buyer.phone}</p> : null}
            {inv.buyer?.gstin ? <p className="font-semibold">GSTIN: {inv.buyer.gstin}</p> : <p className="text-neutral-500">Unregistered buyer</p>}
          </div>
          <div className="py-3 pl-4">
            <p className="text-[10px] font-bold tracking-wider text-[#4B0082] uppercase">Ship to</p>
            {ship || inv.ship_to?.full_name ? <><p className="mt-1 font-semibold">{inv.ship_to?.full_name}</p><p className="whitespace-pre-line">{ship}</p>{inv.ship_to?.phone ? <p>Phone: {inv.ship_to.phone}</p> : null}</> : <p className="mt-1">Same as billing</p>}
          </div>
        </section>

        <table className="mt-4 w-full border-collapse text-[10.5px]">
          <thead>
            <tr className="bg-[#4B0082] text-left text-white">
              <th className="px-1.5 py-1.5">#</th><th className="px-1.5 py-1.5">Description</th><th className="px-1.5 py-1.5">HSN</th>
              <th className="px-1.5 py-1.5 text-right">Qty</th><th className="px-1.5 py-1.5 text-right">Rate</th><th className="px-1.5 py-1.5 text-right">Disc.</th>
              <th className="px-1.5 py-1.5 text-right">Taxable</th><th className="px-1.5 py-1.5 text-right">GST</th>
              {intra ? <><th className="px-1.5 py-1.5 text-right">CGST</th><th className="px-1.5 py-1.5 text-right">SGST</th></> : <th className="px-1.5 py-1.5 text-right">IGST</th>}
              <th className="px-1.5 py-1.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {inv.lines.map((l, n) => (
              <tr key={n} className="border-b align-top">
                <td className="px-1.5 py-2">{n + 1}</td><td className="px-1.5 py-2 font-semibold">{l.name}</td><td className="px-1.5 py-2">{l.hsn || "—"}</td>
                <td className="px-1.5 py-2 text-right">{l.qty}</td><td className="px-1.5 py-2 text-right">{formatPaise(l.unit_price)}</td><td className="px-1.5 py-2 text-right">{l.discount ? formatPaise(l.discount) : "—"}</td>
                <td className="px-1.5 py-2 text-right">{formatPaise(l.taxable)}</td><td className="px-1.5 py-2 text-right">{l.rate}%</td>
                {intra ? <><td className="px-1.5 py-2 text-right">{formatPaise(l.cgst)}</td><td className="px-1.5 py-2 text-right">{formatPaise(l.sgst)}</td></> : <td className="px-1.5 py-2 text-right">{formatPaise(l.igst)}</td>}
                <td className="px-1.5 py-2 text-right">{formatPaise(l.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-[10px] text-neutral-600">Rates are {inv.prices_include_gst ? "inclusive" : "exclusive"} of GST.</p>

        <div className="mt-3 flex justify-between gap-6">
          <div className="max-w-[55%] text-[11px]">
            <p className="text-neutral-600">Amount in words</p>
            <p className="font-semibold">{amountInWords(inv.grand_total)}</p>
            {inv.notes ? <p className="mt-3 text-neutral-600">Note: {inv.notes}</p> : null}
            {inv.cancel_reason ? <p className="mt-3 font-semibold text-red-700">Cancelled: {inv.cancel_reason}</p> : null}
          </div>
          <table className="w-64 text-[11px] tabular-nums">
            <tbody>
              <tr><td className="py-0.5 text-neutral-600">Taxable value</td><td className="text-right">{formatPaise(inv.taxable_total)}</td></tr>
              {intra ? (
                <>
                  <tr><td className="py-0.5 text-neutral-600">CGST</td><td className="text-right">{formatPaise(inv.cgst_total)}</td></tr>
                  <tr><td className="py-0.5 text-neutral-600">SGST</td><td className="text-right">{formatPaise(inv.sgst_total)}</td></tr>
                </>
              ) : <tr><td className="py-0.5 text-neutral-600">IGST</td><td className="text-right">{formatPaise(inv.igst_total)}</td></tr>}
              {inv.charges.map((c, i) => <tr key={i}><td className="py-0.5 text-neutral-600">{c.label}</td><td className="text-right">{formatPaise(c.amount)}</td></tr>)}
              <tr className="border-t-2 border-[#4B0082] text-[13px] font-bold"><td className="pt-1.5">Invoice total</td><td className="pt-1.5 text-right">{formatPaise(inv.grand_total)}</td></tr>
            </tbody>
          </table>
        </div>

        <div className="mt-10 flex items-end justify-end">
          <div className="text-center text-[11px]">
            <div className="h-12" />
            <p className="border-t pt-1">Authorised signatory</p>
            <p className="text-[10px] text-neutral-600">for {seller.legal_name}</p>
          </div>
        </div>
        <footer className="mt-8 border-t pt-2 text-[10px] text-neutral-500">This is a computer-generated tax invoice. GST is charged on goods only; delivery, handling and assembly charges carry no GST.</footer>
      </article>
    </div>
  );
}

export default function GstInvoicePrintPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="min-h-screen bg-canvas print:bg-white">
      <Suspense fallback={<div className="mx-auto max-w-[210mm] p-8"><Skeleton className="h-[36rem] rounded-2xl" /></div>}>
        <Invoice params={params} />
      </Suspense>
    </main>
  );
}
