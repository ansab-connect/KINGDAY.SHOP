"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { saveBillingSettingsAction } from "@/features/billing/settings-actions";
import type { BillingSettings } from "@/features/billing/settings-shared";
import { cn } from "@/lib/utils";

const input = "h-10 w-full rounded-lg border bg-white px-3 text-sm";

function F({ label, value, onChange, hint, wide, area }: { label: string; value: string; onChange: (v: string) => void; hint?: string; wide?: boolean; area?: boolean }) {
  return (
    <label className={cn("flex flex-col gap-1", wide ? "sm:col-span-2" : "")}>
      <span className="text-sm font-medium text-deep">{label}</span>
      {area ? <textarea rows={2} className={cn(input, "h-auto py-2")} value={value} onChange={(e) => onChange(e.target.value)} /> : <input className={input} value={value} onChange={(e) => onChange(e.target.value)} />}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

/** Settings → Billing & legal details: the three documents' headers and the GST invoice number series. */
export function BillingSettingsForm({ initial, canEdit }: { initial: BillingSettings; canEdit: boolean }) {
  const [v, setV] = useState(initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const est = (k: keyof BillingSettings["estimate"]) => (x: string) => setV({ ...v, estimate: { ...v.estimate, [k]: x } });
  const gst = (k: keyof BillingSettings["gstSeller"]) => (x: string) => setV({ ...v, gstSeller: { ...v.gstSeller, [k]: x } });
  const bf = (k: keyof BillingSettings["bestFit"]) => (x: string) => setV({ ...v, bestFit: { ...v.bestFit, [k]: x } });
  const n = v.numbering;
  const preview = n ? `${n.prefix}${String(n.next_value).padStart(n.pad, "0")}` : null;

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => setMsg(await saveBillingSettingsAction({ ...v, numbering: n ? { prefix: n.prefix, next_value: n.next_value } : null })));
      }}
    >
      <fieldset disabled={!canEdit || pending} className="flex flex-col gap-6">
        <section>
          <h3 className="font-heading text-sm font-semibold text-deep">A. Customer Estimation Bill (KING DAY)</h3>
          <p className="mb-3 text-xs text-muted-foreground">Printed on the bill customers download from their order. No company name, GSTIN or GST breakdown.</p>
          <div className="grid gap-3 sm:grid-cols-3">
            <F label="Shop name" value={v.estimate.name} onChange={est("name")} />
            <F label="Address" value={v.estimate.address} onChange={est("address")} />
            <F label="Phone" value={v.estimate.phone} onChange={est("phone")} />
          </div>
        </section>

        <section>
          <h3 className="font-heading text-sm font-semibold text-deep">B. GST Tax Invoice (seller legal details)</h3>
          <p className="mb-3 text-xs text-muted-foreground">Legal name, address and GSTIN are required before the first GST invoice can be issued. Issued invoices keep the details they were issued with.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <F label="Legal name" value={v.gstSeller.legal_name} onChange={gst("legal_name")} />
            <F label="GSTIN" value={v.gstSeller.gstin} onChange={(x) => gst("gstin")(x.toUpperCase())} hint="15 characters, e.g. 32ABCDE1234F1Z5" />
            <F label="Registered address" value={v.gstSeller.address} onChange={gst("address")} wide area />
            <F label="State" value={v.gstSeller.state} onChange={gst("state")} hint="Decides CGST+SGST (same state) or IGST" />
            <F label="PAN (optional)" value={v.gstSeller.pan} onChange={(x) => gst("pan")(x.toUpperCase())} />
            <F label="Phone (optional)" value={v.gstSeller.phone} onChange={gst("phone")} />
            <F label="Email (optional)" value={v.gstSeller.email} onChange={gst("email")} />
          </div>
          {n ? (
            <div className="mt-4 grid gap-3 rounded-xl border bg-muted/30 p-3 sm:grid-cols-3">
              <F label="Invoice number prefix" value={n.prefix} onChange={(x) => setV({ ...v, numbering: { ...n, prefix: x } })} hint='e.g. "MBT KD " (with the space)' />
              <label className="flex flex-col gap-1">
                <span className="text-sm font-medium text-deep">Next number</span>
                <input type="number" min={1} className={input} value={n.next_value} onChange={(e) => setV({ ...v, numbering: { ...n, next_value: Number(e.target.value) } })} />
                <span className="text-xs text-muted-foreground">Can only move forward. Numbers are never reused.</span>
              </label>
              <div className="flex flex-col justify-center text-sm">
                <span className="text-xs text-muted-foreground">Next invoice will be</span>
                <span className="font-mono font-semibold text-deep">{preview}</span>
              </div>
            </div>
          ) : null}
        </section>

        <section>
          <h3 className="font-heading text-sm font-semibold text-deep">C. BEST FIT Service Invoice</h3>
          <p className="mb-3 text-xs text-muted-foreground">BEST FIT identity only (never KING DAY). Empty fields are simply left off the invoice. Tax is shown only when a GSTIN is entered.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <F label="Name on invoices" value={v.bestFit.name} onChange={bf("name")} />
            <F label="Legal name (optional)" value={v.bestFit.legal_name} onChange={bf("legal_name")} />
            <F label="Address" value={v.bestFit.address} onChange={bf("address")} wide area />
            <F label="Phone" value={v.bestFit.phone} onChange={bf("phone")} />
            <F label="Email" value={v.bestFit.email} onChange={bf("email")} />
            <F label="GSTIN (optional)" value={v.bestFit.gstin} onChange={(x) => bf("gstin")(x.toUpperCase())} />
          </div>
        </section>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        {canEdit ? (
          <button disabled={pending} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-5 text-sm font-semibold text-white disabled:opacity-50">
            {pending ? <Loader2 className="size-4 animate-spin" /> : null} Save billing details
          </button>
        ) : (
          <p className="text-sm text-muted-foreground">You can view these details. Editing needs the Settings edit permission.</p>
        )}
        {msg ? <p role="status" className={cn("text-sm", msg.ok ? "text-success" : "text-danger")}>{msg.message}</p> : null}
      </div>
    </form>
  );
}
