"use client";

import { useState, useTransition } from "react";
import { FileText, Loader2 } from "lucide-react";
import { GST_RATES, estimateLines, gstLines, isIntra, type GstDetails } from "@/features/orders/gst";
import { removeGstDetailsAction, saveGstDetailsAction } from "@/features/orders/gst-actions";
import { formatPaise } from "@/lib/format";

type Item = { id: string; product_name: string; variant_name: string | null; sku: string; quantity: number; line_total: number };
const input = "h-10 rounded-lg border bg-white px-3 text-sm";

/** Order page: the GST tax bill (Motherbits Technologies LLP). Starts from the KING DAY order (estimate); a discount can be given on the GST bill only. The order never changes here. */
export function GstBillForm({ order, saved, shipState }: {
  order: { id: string; order_number: string; subtotal: number; discount_total: number; shipping_total: number; grand_total: number; order_items: Item[] };
  saved: GstDetails | null;
  shipState: string | null;
}) {
  const [d, setD] = useState<GstDetails>(() => ({
    invoice_no: saved?.invoice_no ?? `GST-${order.order_number}`,
    invoice_date: saved?.invoice_date ?? new Date().toISOString().slice(0, 10),
    buyer_gstin: saved?.buyer_gstin ?? "",
    ship_hsn: saved?.ship_hsn ?? "9968",
    tax_type: saved?.tax_type ?? "auto",
    items: Object.fromEntries(order.order_items.map((i) => [i.id, { hsn: saved?.items?.[i.id]?.hsn ?? "", rate: saved?.items?.[i.id]?.rate ?? 18 }])),
  }));
  const [reason, setReason] = useState(saved?.discount_reason ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [pending, start] = useTransition();
  const intraState = isIntra(d, shipState);
  const [inclusive, setInclusive] = useState(true);
  // Estimate = the KING DAY order. The price boxes are for the GST bill only (a discount, never more than the estimate).
  const base = estimateLines(order, d, intraState).filter((l) => l.key !== "ship");
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(base.map((l) => [l.key, String((saved?.prices?.[l.key] ?? l.total) / 100)])));
  const own: Record<string, number> = {};
  for (const l of base) {
    const v = Math.round((Number(prices[l.key]) || 0) * 100 * (inclusive ? 1 : 1 + (d.items[l.key]?.rate ?? 18) / 100));
    if (l.total - v >= 100) own[l.key] = Math.max(0, v); // ignore paise rounding from the GST maths
  }
  const over = base.some((l) => Math.round((Number(prices[l.key]) || 0) * 100 * (inclusive ? 1 : 1 + (d.items[l.key]?.rate ?? 18) / 100)) - l.total >= 100);
  const bill = { ...d, prices: own, discount_reason: reason };
  const lines = gstLines(order, bill, intraState);
  const tax = lines.reduce((n, l) => n + l.cgst + l.sgst + l.igst, 0);
  const total = lines.reduce((n, l) => n + l.total, 0);
  const diff = order.grand_total - total;
  const setItem = (id: string, k: "hsn" | "rate", v: string) => setD((x) => ({ ...x, items: { ...x.items, [id]: { ...x.items[id], [k]: k === "rate" ? Number(v) : v } } }));

  return (
    <div className="flex flex-col gap-4">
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
            <tr><th className="px-3 py-2">Item</th><th className="px-3 py-2">HSN</th><th className="px-3 py-2">
              <select
                aria-label="Price with or without GST"
                value={inclusive ? "incl" : "excl"}
                onChange={(e) => {
                  const inc = e.target.value === "incl";
                  // Keep the same amounts: switch what the boxes show.
                  setPrices(Object.fromEntries(base.map((l) => [l.key, String(Math.round((inc ? l.total : l.taxable)) / 100)])));
                  setInclusive(inc);
                }}
                className="h-8 rounded-md border bg-white px-2 text-xs font-semibold normal-case"
              >
                <option value="incl">Price ₹ incl. GST</option>
                <option value="excl">Price ₹ excl. GST</option>
              </select>
            </th><th className="px-3 py-2">GST %</th><th className="px-3 py-2 text-right">Taxable</th><th className="px-3 py-2 text-right">{intraState ? "CGST + SGST" : "IGST"}</th></tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.key} className="border-t">
                <td className="px-3 py-2">{l.name}</td>
                <td className="px-3 py-2">
                  {l.key === "ship"
                    ? <input value={d.ship_hsn} onChange={(e) => setD({ ...d, ship_hsn: e.target.value })} className={`${input} w-24`} />
                    : <input value={d.items[l.key]?.hsn ?? ""} onChange={(e) => setItem(l.key, "hsn", e.target.value)} placeholder="e.g. 9503" className={`${input} w-24`} />}
                </td>
                <td className="px-3 py-2">
                  {l.key === "ship" ? formatPaise(l.total) : <input type="number" min={0} inputMode="decimal" value={prices[l.key] ?? ""} onChange={(e) => setPrices((x) => ({ ...x, [l.key]: e.target.value }))} className={`${input} w-28`} />}
                </td>
                <td className="px-3 py-2">
                  {l.key === "ship" ? `${l.rate}%` : (
                    <select value={d.items[l.key]?.rate ?? 18} onChange={(e) => setItem(l.key, "rate", e.target.value)} className={input}>
                      {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                    </select>
                  )}
                </td>
                <td className="px-3 py-2 text-right tabular">{formatPaise(l.taxable)}</td>
                <td className="px-3 py-2 text-right tabular">{formatPaise(l.cgst + l.sgst + l.igst)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-deep">
        Estimate (KING DAY order) <b>{formatPaise(order.grand_total)}</b>{diff > 0 ? <> · GST bill discount <b className="text-warning">{formatPaise(diff)}</b></> : null} · GST bill total <b>{formatPaise(total)}</b> = taxable {formatPaise(total - tax)} + GST {formatPaise(tax)} ({intraState ? "CGST + SGST, Kerala" : "IGST, outside Kerala"}).
      </p>
      {over ? <p className="text-sm text-danger">A GST bill price can&apos;t be more than the order price.</p> : null}
      {diff > 0 ? (
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Why the discount (required)</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. damage on delivery, customer discount" className={input} />
        </label>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending || over} onClick={() => start(async () => setMsg(await saveGstDetailsAction(order.id, bill)))} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-5 text-sm font-semibold text-white disabled:opacity-60">
          {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null} Save
        </button>
        <a href={`/order-invoice/${order.id}?gst=1`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-lg border px-5 text-sm font-semibold text-deep hover:bg-muted">
          <FileText aria-hidden className="size-4" /> Download GST tax invoice
        </a>
        {saved ? (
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
