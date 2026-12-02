"use client";

import { useState, useTransition } from "react";
import { FileText, Loader2 } from "lucide-react";
import { GST_RATES, gstLines, isIntra, lineRate, type GstDetails } from "@/features/orders/gst";
import { removeGstDetailsAction, saveGstDetailsAction } from "@/features/orders/gst-actions";
import { formatPaise } from "@/lib/format";

type Item = { id: string; product_name: string; variant_name: string | null; sku: string; quantity: number; line_total: number; gst_rate?: number | null; hsn_code?: string | null };
const input = "h-10 rounded-lg border bg-white px-3 text-sm";

/**
 * Order page: the GST tax invoice. Amounts always come from the order (product amounts only;
 * delivery is outside GST). Rates and HSN come from the product when the order was placed;
 * staff can correct HSN, rate, tax type, invoice no./date and buyer GSTIN here.
 */
export function GstBillForm({ order, saved, shipState, gstMode }: {
  order: { id: string; order_number: string; subtotal: number; discount_total: number; shipping_total: number; grand_total: number; order_items: Item[] };
  saved: GstDetails | null;
  shipState: string | null;
  gstMode: boolean;
}) {
  const [d, setD] = useState<GstDetails>(() => ({
    invoice_no: saved?.invoice_no ?? order.order_number,
    invoice_date: saved?.invoice_date ?? new Date().toISOString().slice(0, 10),
    buyer_gstin: saved?.buyer_gstin ?? "",
    tax_type: saved?.tax_type ?? "auto",
    items: Object.fromEntries(order.order_items.map((i) => [i.id, { hsn: saved?.items?.[i.id]?.hsn || i.hsn_code || "", rate: lineRate(i, saved) }])),
  }));
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const intraState = isIntra(d, shipState);
  const lines = gstLines(order, d, intraState);
  const tax = lines.reduce((n, l) => n + l.cgst + l.sgst + l.igst, 0);
  const products = lines.reduce((n, l) => n + l.total, 0);
  const setItem = (id: string, k: "hsn" | "rate", v: string) => setD((x) => ({ ...x, items: { ...x.items, [id]: { ...x.items[id], [k]: k === "rate" ? Number(v) : v } } }));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        {gstMode
          ? "Earlier GST bill: this order was placed with GST invoice ON, so it already counts in GST Returns. Customers now always get the KING DAY estimate."
          : "Earlier GST bill (staff only). Saving here keeps it in GST Returns as before. New GST invoices use the MBT KD numbering above."}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Tax invoice no.</span><input value={d.invoice_no} onChange={(e) => setD({ ...d, invoice_no: e.target.value })} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Invoice date</span><input type="date" value={d.invoice_date} onChange={(e) => setD({ ...d, invoice_date: e.target.value })} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Tax type</span>
          <select value={d.tax_type ?? "auto"} onChange={(e) => setD({ ...d, tax_type: e.target.value as GstDetails["tax_type"] })} className={input}>
            <option value="auto">Auto (by delivery state)</option>
            <option value="intra">CGST + SGST (within Kerala)</option>
            <option value="inter">IGST (other state)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Buyer GSTIN (optional)</span><input value={d.buyer_gstin} onChange={(e) => setD({ ...d, buyer_gstin: e.target.value.toUpperCase() })} placeholder="For business buyers" className={input} /></label>
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-muted/60 text-left text-xs font-semibold text-muted-foreground uppercase">
            <tr><th className="px-3 py-2">Item</th><th className="px-3 py-2">HSN</th><th className="px-3 py-2 text-right">Amount</th><th className="px-3 py-2">GST %</th><th className="px-3 py-2 text-right">Taxable</th><th className="px-3 py-2 text-right">{intraState ? "CGST + SGST" : "IGST"}</th></tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.key} className="border-t">
                <td className="px-3 py-2">{l.name}</td>
                <td className="px-3 py-2"><input value={d.items[l.key]?.hsn ?? ""} onChange={(e) => setItem(l.key, "hsn", e.target.value)} placeholder="e.g. 9503" className={`${input} w-24`} /></td>
                <td className="px-3 py-2 text-right tabular">{formatPaise(l.total)}</td>
                <td className="px-3 py-2">
                  <select value={d.items[l.key]?.rate ?? 18} onChange={(e) => setItem(l.key, "rate", e.target.value)} className={input}>
                    {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                  </select>
                </td>
                <td className="px-3 py-2 text-right tabular">{formatPaise(l.taxable)}</td>
                <td className="px-3 py-2 text-right tabular">{formatPaise(l.cgst + l.sgst + l.igst)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-deep">
        Products {formatPaise(products)} = taxable {formatPaise(products - tax)} + GST {formatPaise(tax)} ({intraState ? "CGST + SGST, Kerala" : "IGST, outside Kerala"})
        {order.shipping_total > 0 ? <> · Delivery {formatPaise(order.shipping_total)} (no GST)</> : null} · Grand total <b>{formatPaise(order.grand_total)}</b>.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => start(async () => setMsg(await saveGstDetailsAction(order.id, d)))} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-5 text-sm font-semibold text-white disabled:opacity-60">
          {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null} Save
        </button>
        <a href={`/order-invoice/${order.id}?gst=1`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border px-5 text-sm font-semibold text-deep hover:bg-muted">
          <FileText aria-hidden className="size-4" /> Download GST tax invoice
        </a>
        {saved && !gstMode ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => { if (confirm("Remove this GST bill? It will no longer count in GST Returns. The order itself does not change.")) start(async () => setMsg(await removeGstDetailsAction(order.id))); }}
            className="inline-flex h-10 items-center rounded-lg border border-danger px-5 text-sm font-semibold text-danger disabled:opacity-60"
          >
            Remove GST bill
          </button>
        ) : null}
      </div>
      {msg ? <p className={msg.ok ? "text-sm text-success" : "text-sm text-danger"}>{msg.message}</p> : null}
    </div>
  );
}
