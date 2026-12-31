import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SharePdfButton } from "@/components/billing/share-pdf-button";
import { PaperSize } from "@/components/admin/paper-size";
import { PrintButton } from "@/components/admin/print-button";
import { Skeleton } from "@/components/ui/skeleton";
import { amountInWords } from "@/features/billing/gst-invoice";
import { can, getCurrentUser } from "@/features/auth/session";
import { getPurchaseBill } from "@/features/purchases/queries";
import { PURCHASE_KIND_LABEL } from "@/features/purchases/shared";
import { formatDate, formatPaise } from "@/lib/format";

export const metadata: Metadata = { title: "Purchase invoice", robots: { index: false, follow: false } };

type Item = { description: string; hsn?: string | null; quantity: number; unit_cost_paise: number; discount_paise?: number; gst_rate: number; line_total_paise: number; taxable_paise?: number | null; cgst_paise?: number; sgst_paise?: number; igst_paise?: number; total_paise?: number | null; position: number; variant: { sku: string } | null };

/** A4 copy of a purchase (GST purchase invoice, estimation purchase or earlier bill) for print / PDF. */
async function Doc({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await getCurrentUser();
  if (!me || !(can(me, "purchases", "view") || can(me, "accounts", "view"))) notFound();
  const b = await getPurchaseBill(id);
  if (!b) notFound();
  const n = (v: unknown) => Number(v ?? 0);
  const kind = ((b.purchase_type as string) ?? "standard") as "gst" | "estimate" | "standard";
  const gst = kind !== "estimate";
  const intra = b.tax_type !== "inter";
  const items = [...((b.purchase_bill_items ?? []) as unknown as Item[])].sort((x, y) => x.position - y.position);
  const status = (b.status as string) ?? "received";

  return (
    <div className="mx-auto max-w-[210mm] px-4 py-8 print:max-w-none print:p-0">
      <div className="mb-4 flex flex-wrap items-center justify-end gap-3 print:hidden"><PaperSize name="purchase" /><SharePdfButton fileName={String(b.bill_number)} /><PrintButton /></div>
      <article data-paper className="relative bg-white p-[12mm] text-[12px] leading-snug text-[#1A0F2E] shadow-card print:p-0 print:shadow-none">
        {status !== "received" ? <p aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center text-[80px] font-black tracking-widest text-red-500/10 uppercase -rotate-12">{status}</p> : null}
        <header className="flex items-start justify-between gap-6 border-b-2 border-[#4B0082] pb-4">
          <div>
            <p className="text-[10px] font-bold tracking-wider text-[#4B0082] uppercase">Supplier</p>
            <p className="text-lg font-bold">{b.supplier_name as string}</p>
            {b.supplier_gstin ? <p className="font-semibold">GSTIN: {b.supplier_gstin as string}</p> : null}
          </div>
          <div className="text-right">
            <p className="text-xl font-bold tracking-wide text-[#4B0082] uppercase">{PURCHASE_KIND_LABEL[kind]}</p>
            <table className="mt-2 ml-auto text-[11px]">
              <tbody>
                <tr><td className="pr-3 text-neutral-600">{kind === "gst" ? "Supplier invoice no." : "Bill no."}</td><td className="font-mono font-semibold">{(b.supplier_bill_no as string | null) ?? "—"}</td></tr>
                <tr><td className="pr-3 text-neutral-600">Invoice date</td><td>{formatDate(new Date(`${b.bill_date as string}T00:00:00`))}</td></tr>
                <tr><td className="pr-3 text-neutral-600">Our ref.</td><td className="font-mono">{b.bill_number as string}</td></tr>
                {kind === "gst" ? <tr><td className="pr-3 text-neutral-600">Tax</td><td>{intra ? "CGST + SGST (intra-state)" : "IGST (inter-state)"}</td></tr> : null}
                {b.place_of_supply ? <tr><td className="pr-3 text-neutral-600">Place of supply</td><td>{b.place_of_supply as string}</td></tr> : null}
              </tbody>
            </table>
          </div>
        </header>

        <table className="mt-4 w-full border-collapse text-[10.5px]">
          <thead>
            <tr className="bg-[#4B0082] text-left text-white">
              <th className="px-1.5 py-1.5">#</th><th className="px-1.5 py-1.5">Item</th>{gst ? <th className="px-1.5 py-1.5">HSN</th> : null}
              <th className="px-1.5 py-1.5 text-right">Qty</th><th className="px-1.5 py-1.5 text-right">Rate</th><th className="px-1.5 py-1.5 text-right">Disc.</th>
              <th className="px-1.5 py-1.5 text-right">{gst ? "Taxable" : "Amount"}</th>
              {gst ? <><th className="px-1.5 py-1.5 text-right">GST</th>{intra ? <><th className="px-1.5 py-1.5 text-right">CGST</th><th className="px-1.5 py-1.5 text-right">SGST</th></> : <th className="px-1.5 py-1.5 text-right">IGST</th>}<th className="px-1.5 py-1.5 text-right">Total</th></> : null}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {items.map((i, k) => {
              const taxable = i.taxable_paise != null ? n(i.taxable_paise) : n(i.line_total_paise);
              const legacyGst = Math.round((taxable * n(i.gst_rate)) / 100);
              return (
                <tr key={k} className="border-b align-top">
                  <td className="px-1.5 py-2">{k + 1}</td>
                  <td className="px-1.5 py-2 font-semibold">{i.description}{i.variant?.sku ? <span className="block font-mono text-[9px] font-normal text-neutral-500">{i.variant.sku}</span> : null}</td>
                  {gst ? <td className="px-1.5 py-2">{i.hsn || "—"}</td> : null}
                  <td className="px-1.5 py-2 text-right">{i.quantity}</td>
                  <td className="px-1.5 py-2 text-right">{formatPaise(n(i.unit_cost_paise))}</td>
                  <td className="px-1.5 py-2 text-right">{n(i.discount_paise) ? formatPaise(n(i.discount_paise)) : "—"}</td>
                  <td className="px-1.5 py-2 text-right">{formatPaise(taxable)}</td>
                  {gst ? (
                    <>
                      <td className="px-1.5 py-2 text-right">{n(i.gst_rate)}%</td>
                      {kind === "standard" ? (
                        intra ? <><td className="px-1.5 py-2 text-right" colSpan={2}>{formatPaise(legacyGst)}</td></> : <td className="px-1.5 py-2 text-right">{formatPaise(legacyGst)}</td>
                      ) : intra ? (
                        <><td className="px-1.5 py-2 text-right">{formatPaise(n(i.cgst_paise))}</td><td className="px-1.5 py-2 text-right">{formatPaise(n(i.sgst_paise))}</td></>
                      ) : (
                        <td className="px-1.5 py-2 text-right">{formatPaise(n(i.igst_paise))}</td>
                      )}
                      <td className="px-1.5 py-2 text-right">{formatPaise(i.total_paise != null ? n(i.total_paise) : taxable + legacyGst)}</td>
                    </>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>

        <div className="mt-3 flex justify-between gap-6">
          <div className="max-w-[55%] text-[11px]">
            <p className="text-neutral-600">Amount in words</p>
            <p className="font-semibold">{amountInWords(n(b.total_paise))}</p>
            {b.notes ? <p className="mt-3 text-neutral-600">Note: {b.notes as string}</p> : null}
            {b.cancel_reason ? <p className="mt-3 font-semibold text-red-700">Cancelled: {b.cancel_reason as string}</p> : null}
          </div>
          <table className="w-64 text-[11px] tabular-nums">
            <tbody>
              <tr><td className="py-0.5 text-neutral-600">{gst ? "Taxable value" : "Items total"}</td><td className="text-right">{formatPaise(n(b.subtotal_paise))}</td></tr>
              {kind === "gst" ? (
                intra ? (
                  <><tr><td className="py-0.5 text-neutral-600">CGST</td><td className="text-right">{formatPaise(n(b.cgst_paise))}</td></tr><tr><td className="py-0.5 text-neutral-600">SGST</td><td className="text-right">{formatPaise(n(b.sgst_paise))}</td></tr></>
                ) : <tr><td className="py-0.5 text-neutral-600">IGST</td><td className="text-right">{formatPaise(n(b.igst_paise))}</td></tr>
              ) : kind === "standard" ? <tr><td className="py-0.5 text-neutral-600">GST</td><td className="text-right">{formatPaise(n(b.tax_paise))}</td></tr> : null}
              {n(b.other_charges_paise) ? <tr><td className="py-0.5 text-neutral-600">Other charges</td><td className="text-right">{formatPaise(n(b.other_charges_paise))}</td></tr> : null}
              <tr className="border-t-2 border-[#4B0082] text-[13px] font-bold"><td className="pt-1.5">Invoice total</td><td className="pt-1.5 text-right">{formatPaise(n(b.total_paise))}</td></tr>
            </tbody>
          </table>
        </div>
        <footer className="mt-8 border-t pt-2 text-[10px] text-neutral-500">Purchase record copy for KING DAY accounts. Input tax credit is claimed only after review under GST rules.</footer>
      </article>
    </div>
  );
}

export default function PurchaseInvoicePrintPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="min-h-screen bg-canvas print:bg-white">
      <Suspense fallback={<div className="mx-auto max-w-[210mm] p-8"><Skeleton className="h-[36rem] rounded-2xl" /></div>}>
        <Doc params={params} />
      </Suspense>
    </main>
  );
}
