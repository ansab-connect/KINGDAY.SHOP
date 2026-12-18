"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileCheck2, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { computeInvoice, GST_RATES, type GstCharge, type GstLineInput, type ShipTo } from "@/features/billing/gst-invoice";
import { deleteGstDraftAction, issueGstInvoiceAction, saveGstDraftAction } from "@/features/billing/gst-invoice-actions";
import type { GstPurchasePick } from "@/features/billing/gst-invoice-data";
import { createBillAction } from "@/features/billing/actions";
import { formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";

export type EditorDraft = {
  id: string;
  invoice_date: string;
  tax_type: "intra" | "inter";
  place_of_supply: string;
  prices_include_gst: boolean;
  buyer: { name: string; phone: string; email: string; gstin: string; address: string; state: string };
  lines: GstLineInput[];
  charges: GstCharge[];
  notes: string;
  ship_to: ShipTo;
};

const input = "h-9 w-full rounded-lg border bg-white px-2.5 text-sm";
const rupees = (p: number) => (Number.isFinite(p) ? String(Math.round(p) / 100) : "");
const toPaise = (v: string) => Math.max(0, Math.round(Number(v || 0) * 100));

/**
 * Draft GST tax invoice editor (Accounts / order editors). Everything is editable until Issue;
 * the server recomputes taxable value and GST, then the database gives the MBT KD number.
 */
export function GstInvoiceEditor({ initial, nextNumber, sellerReady, afterDelete, picks = [] }: { initial: EditorDraft; nextNumber: string | null; sellerReady: boolean; afterDelete?: string; picks?: GstPurchasePick[] }) {
  const router = useRouter();
  const [d, setD] = useState(initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  // Optional: also make a KING DAY estimation (sale) bill with the same items when issuing.
  const [est, setEst] = useState(false);
  const [estPay, setEstPay] = useState<"cash" | "upi" | "card" | "bank_transfer" | "none">("cash");
  const issue = async () => {
    const r = await issueGstInvoiceAction(d.id, payload());
    if (!r.ok || !est) return setMsg(r);
    const items = [
      ...d.lines.map((l, i) => ({ l, t: calc.lines[i].total })).filter(({ l }) => l.name.trim()).map(({ l, t }) => {
        const even = l.qty > 0 && t % l.qty === 0;
        return { variant_id: null, description: (even ? l.name : `${l.name} (× ${l.qty})`).slice(0, 200), quantity: even ? l.qty : 1, unit_price: even ? t / l.qty : t, warranty: "" };
      }),
      ...d.charges.filter((c) => c.amount > 0).map((c) => ({ variant_id: null, description: c.label.slice(0, 200), quantity: 1, unit_price: c.amount, warranty: "" })),
    ];
    const total = items.reduce((n, x) => n + x.unit_price * x.quantity, 0);
    const b = await createBillAction({
      kind: "sale", customer_id: null, customer_name: d.buyer.name || "Customer", customer_phone: d.buyer.phone, customer_address: d.buyer.address,
      vehicle: "", note: `Estimation for GST invoice. ${d.notes}`.trim().slice(0, 1000), discount: 0,
      payments: estPay === "none" ? [] : [{ method: estPay, amount: total, reference: "" }], items,
    });
    setMsg(b.ok ? { ok: true, message: `${r.message} Estimation bill ${b.number} made too.` } : { ok: false, message: `${r.message} Estimation bill not made: ${b.error}` });
  };
  const intra = d.tax_type === "intra";
  const calc = computeInvoice(d.lines, d.charges, intra, d.prices_include_gst);
  const payload = () => ({ ...d, id: undefined });
  const setLine = (i: number, patch: Partial<GstLineInput>) => setD({ ...d, lines: d.lines.map((l, n) => (n === i ? { ...l, ...patch } : l)) });
  const setBuyer = (k: keyof EditorDraft["buyer"], v: string) => setD({ ...d, buyer: { ...d.buyer, [k]: v } });
  const setShip = (k: keyof ShipTo, v: string) => setD({ ...d, ship_to: { ...d.ship_to, [k]: v } });

  return (
    <div className="flex flex-col gap-4 rounded-xl border-2 border-dashed border-gold/50 bg-gold-50/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-heading font-semibold text-deep">Draft GST tax invoice <span className="ml-1 rounded-full bg-white px-2 py-0.5 text-xs font-medium text-muted-foreground">not in GST Returns</span></p>
        {nextNumber ? <p className="text-xs text-muted-foreground">Will be issued as <span className="font-mono font-semibold text-deep">{nextNumber}</span> (or the next free number)</p> : null}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Invoice date</span><input type="date" value={d.invoice_date} onChange={(e) => setD({ ...d, invoice_date: e.target.value })} className={input} /><span className="text-xs text-muted-foreground">Empty = the day you issue</span></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Tax type</span>
          <select value={d.tax_type} onChange={(e) => setD({ ...d, tax_type: e.target.value as EditorDraft["tax_type"] })} className={input}>
            <option value="intra">CGST + SGST (same state)</option>
            <option value="inter">IGST (other state)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Place of supply</span><input value={d.place_of_supply} onChange={(e) => setD({ ...d, place_of_supply: e.target.value })} placeholder="32-Kerala" className={input} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Prices</span>
          <select value={d.prices_include_gst ? "incl" : "excl"} onChange={(e) => setD({ ...d, prices_include_gst: e.target.value === "incl" })} className={input}>
            <option value="incl">Include GST (split out)</option>
            <option value="excl">Exclude GST (price = taxable value)</option>
          </select>
        </label>
      </div>

      <fieldset className="grid gap-3 rounded-xl border bg-white p-3 sm:grid-cols-2 lg:grid-cols-3">
        <legend className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Buyer (billing details — never the delivery address)</legend>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Name / company</span><input value={d.buyer.name} onChange={(e) => setBuyer("name", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">GSTIN (optional)</span><input value={d.buyer.gstin} onChange={(e) => setBuyer("gstin", e.target.value.toUpperCase())} placeholder="For business buyers" className={input} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Phone</span><input value={d.buyer.phone} onChange={(e) => setBuyer("phone", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2"><span className="font-medium text-deep">Billing address</span><textarea rows={2} value={d.buyer.address} onChange={(e) => setBuyer("address", e.target.value)} className={cn(input, "h-auto py-1.5")} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Email</span><input value={d.buyer.email} onChange={(e) => setBuyer("email", e.target.value)} className={input} /></label>
      </fieldset>

      <fieldset className="grid gap-3 rounded-xl border bg-white p-3 sm:grid-cols-2 lg:grid-cols-4">
        <legend className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Ship to (customer&apos;s delivery address — printed on the bill)</legend>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Name</span><input value={d.ship_to.full_name} onChange={(e) => setShip("full_name", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Phone</span><input value={d.ship_to.phone} onChange={(e) => setShip("phone", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2"><span className="font-medium text-deep">Address line 1</span><input value={d.ship_to.line1} onChange={(e) => setShip("line1", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm sm:col-span-2"><span className="font-medium text-deep">Address line 2</span><input value={d.ship_to.line2} onChange={(e) => setShip("line2", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Landmark</span><input value={d.ship_to.landmark} onChange={(e) => setShip("landmark", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">City</span><input value={d.ship_to.city} onChange={(e) => setShip("city", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">State</span><input value={d.ship_to.state} onChange={(e) => setShip("state", e.target.value)} className={input} /></label>
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">PIN code</span><input value={d.ship_to.postal_code} onChange={(e) => setShip("postal_code", e.target.value.replace(/\D/g, "").slice(0, 6))} className={input} /></label>
        <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-4">Filled from the order&apos;s delivery address. Leave everything empty to print “Same as billing”.</p>
      </fieldset>

      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full min-w-[880px] text-sm">
          <thead className="bg-muted/60 text-left text-xs font-semibold text-muted-foreground uppercase">
            <tr>
              <th className="px-2 py-2">Product</th><th className="px-2 py-2">HSN</th><th className="px-2 py-2">Qty</th><th className="px-2 py-2">Price ₹ {d.prices_include_gst ? "(incl.)" : "(taxable)"}</th>
              <th className="px-2 py-2">Discount ₹</th><th className="px-2 py-2">GST</th><th className="px-2 py-2 text-right">Taxable</th><th className="px-2 py-2 text-right">{intra ? "CGST+SGST" : "IGST"}</th><th className="px-2 py-2 text-right">Total</th><th />
            </tr>
          </thead>
          <tbody>
            {d.lines.map((l, i) => {
              const c = calc.lines[i];
              return (
                <tr key={i} className="border-t align-top">
                  <td className="px-2 py-1.5"><input value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} className={cn(input, "min-w-48")} /></td>
                  <td className="px-2 py-1.5"><input value={l.hsn} onChange={(e) => setLine(i, { hsn: e.target.value.replace(/\D/g, "").slice(0, 8) })} placeholder="9503" className={cn(input, "w-24")} /></td>
                  <td className="px-2 py-1.5">
                    <input type="number" min={1} value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} className={cn(input, "w-16")} />
                    {(() => {
                      const p = picks.find((x) => x.name.trim().toLowerCase() === l.name.trim().toLowerCase());
                      if (!p) return null;
                      return <p className={cn("mt-0.5 text-[11px] font-semibold", p.stock < 0 || l.qty > p.stock ? "text-danger" : p.stock === 0 ? "text-gold-800" : "text-success")}>Stock {p.stock}</p>;
                    })()}
                  </td>
                  <td className="px-2 py-1.5"><input type="number" min={0} step="0.01" value={rupees(l.unit_price)} onChange={(e) => setLine(i, { unit_price: toPaise(e.target.value) })} className={cn(input, "w-28")} /></td>
                  <td className="px-2 py-1.5"><input type="number" min={0} step="0.01" value={rupees(l.discount)} onChange={(e) => setLine(i, { discount: toPaise(e.target.value) })} className={cn(input, "w-24")} /></td>
                  <td className="px-2 py-1.5">
                    <select value={l.rate} onChange={(e) => setLine(i, { rate: Number(e.target.value) })} className={cn(input, "w-20")}>
                      {GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatPaise(c.taxable)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{formatPaise(c.cgst + c.sgst + c.igst)}</td>
                  <td className="px-2 py-1.5 text-right font-semibold tabular-nums">{formatPaise(c.total)}</td>
                  <td className="px-2 py-1.5"><button type="button" aria-label="Remove line" onClick={() => setD((cur) => ({ ...cur, lines: cur.lines.length > 1 ? cur.lines.filter((_, n) => n !== i) : [{ name: "", hsn: "", qty: 1, unit_price: 0, discount: 0, rate: 18 }] }))} className="rounded-lg p-1.5 text-danger hover:bg-danger-soft disabled:opacity-30"><Trash2 className="size-4" /></button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" onClick={() => setD({ ...d, lines: [...d.lines, { name: "", hsn: "", qty: 1, unit_price: 0, discount: 0, rate: 18 }] })} className="m-2 inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold text-royal"><Plus className="size-3.5" /> Add product line</button>
        {picks.length ? (
          <select
            aria-label="Add an item from GST stock (bought on GST purchases)"
            className="m-2 h-8 max-w-xs rounded-lg border bg-white px-2 text-xs font-semibold text-royal"
            value=""
            onChange={(e) => {
              const p = picks.find((x) => x.key === e.target.value);
              if (!p) return;
              const blank = d.lines.length === 1 && !d.lines[0].name.trim();
              const line = { name: p.name, hsn: p.hsn, qty: 1, unit_price: p.price, discount: 0, rate: p.rate };
              setD({ ...d, lines: blank ? [line] : [...d.lines, line] });
            }}
          >
            <option value="">+ From GST stock…</option>
            {picks.map((p) => <option key={p.key} value={p.key}>{p.stock > 0 ? "🟢" : p.stock === 0 ? "🟡" : "🔴"} {p.name} · Stock {p.stock}</option>)}
          </select>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-deep">Other charges (no GST: delivery, handling, assembly)</p>
          {d.charges.map((c, i) => (
            <div key={i} className="flex gap-2">
              <input value={c.label} onChange={(e) => setD({ ...d, charges: d.charges.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)) })} className={input} />
              <input type="number" min={0} step="0.01" value={rupees(c.amount)} onChange={(e) => setD({ ...d, charges: d.charges.map((x, n) => (n === i ? { ...x, amount: toPaise(e.target.value) } : x)) })} className={cn(input, "w-32")} />
              <button type="button" aria-label="Remove charge" onClick={() => setD({ ...d, charges: d.charges.filter((_, n) => n !== i) })} className="rounded-lg p-1.5 text-danger hover:bg-danger-soft"><Trash2 className="size-4" /></button>
            </div>
          ))}
          <button type="button" onClick={() => setD({ ...d, charges: [...d.charges, { label: "Handling charges (no GST)", amount: 0 }] })} className="inline-flex h-8 w-fit items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold text-royal"><Plus className="size-3.5" /> Add charge</button>
          <label className="mt-2 flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Note on invoice (optional)</span><input value={d.notes} maxLength={500} onChange={(e) => setD({ ...d, notes: e.target.value })} className={input} /></label>
        </div>
        <dl className="ml-auto flex w-full max-w-xs flex-col gap-1 text-sm tabular-nums">
          <div className="flex justify-between"><dt className="text-muted-foreground">Taxable value</dt><dd>{formatPaise(calc.totals.taxable_total)}</dd></div>
          {intra ? (
            <>
              <div className="flex justify-between"><dt className="text-muted-foreground">CGST</dt><dd>{formatPaise(calc.totals.cgst_total)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">SGST</dt><dd>{formatPaise(calc.totals.sgst_total)}</dd></div>
            </>
          ) : <div className="flex justify-between"><dt className="text-muted-foreground">IGST</dt><dd>{formatPaise(calc.totals.igst_total)}</dd></div>}
          {calc.totals.charges_total ? <div className="flex justify-between"><dt className="text-muted-foreground">Charges (no GST)</dt><dd>{formatPaise(calc.totals.charges_total)}</dd></div> : null}
          <div className="mt-1 flex justify-between border-t pt-1.5 text-base font-bold text-deep"><dt>Invoice total</dt><dd>{formatPaise(calc.totals.grand_total)}</dd></div>
        </dl>
      </div>

      {!sellerReady ? <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">Before issuing: add MOTHERBITS legal name, address and GSTIN in <a href="/admin/settings#billing" className="font-semibold underline">Settings → Billing &amp; legal details</a>.</p> : null}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-white px-3 py-2 text-sm">
        <label className="flex items-center gap-2 font-semibold text-deep"><input type="checkbox" checked={est} onChange={(e) => setEst(e.target.checked)} className="size-4" /> Also make an Estimation bill</label>
        {est ? (
          <label className="flex items-center gap-2 text-muted-foreground">Paid by
            <select value={estPay} onChange={(e) => setEstPay(e.target.value as typeof estPay)} className="h-8 rounded-lg border px-2 text-sm text-deep">
              <option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank_transfer">Bank transfer</option><option value="none">Not paid yet</option>
            </select>
          </label>
        ) : null}
        {est ? <span className="text-xs text-muted-foreground">Same items and total, made when you press Issue. Shows in Billing (estimation). Stock isn&apos;t reduced twice.</span> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => start(async () => setMsg(await saveGstDraftAction(d.id, payload())))} className="inline-flex h-10 items-center gap-2 rounded-lg border bg-white px-4 text-sm font-semibold text-deep disabled:opacity-60">
          {pending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save draft
        </button>
        <button type="button" disabled={pending || !sellerReady} onClick={() => { if (confirm("Issue this GST invoice? It gets the next number, counts in GST Returns and can no longer be edited (only cancelled).")) start(issue); }} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-4 text-sm font-semibold text-white disabled:opacity-60">
          <FileCheck2 className="size-4" /> Issue invoice
        </button>
        <a href={`/admin/gst-invoices/${d.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center rounded-lg border bg-white px-4 text-sm font-semibold text-deep">Preview</a>
        <button type="button" disabled={pending} onClick={() => { if (confirm("Delete this draft?")) start(async () => { const r = await deleteGstDraftAction(d.id); setMsg(r); if (r.ok && afterDelete) router.push(afterDelete); }); }} className="inline-flex h-10 items-center rounded-lg px-4 text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-60">Delete draft</button>
      </div>
      {msg ? <p role="status" className={msg.ok ? "text-sm text-success" : "text-sm text-danger"}>{msg.message}</p> : null}
    </div>
  );
}
