"use client";

import { useState, useTransition } from "react";
import { Loader2, Receipt } from "lucide-react";
import { clearBillingAddressAction, saveBillingAddressAction } from "@/features/account/billing-actions";
import type { BillingAddress } from "@/features/account/billing-address";
import { cn } from "@/lib/utils";

const EMPTY: BillingAddress = { name: "", gstin: "", phone: "", line1: "", line2: "", city: "", state: "Kerala", postal_code: "" };
const input = "h-11 w-full rounded-xl border bg-white px-3 text-base sm:text-sm";

/** "Billing address" card on My Addresses: separate from delivery addresses, never filled from them. */
export function BillingAddressForm({ initial }: { initial: BillingAddress | null }) {
  const [v, setV] = useState<BillingAddress>({ ...EMPTY, ...(initial ?? {}) });
  const [open, setOpen] = useState(!initial);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const f = (k: keyof BillingAddress, label: string, opts: { wide?: boolean; hint?: string; mode?: "numeric" } = {}) => (
    <label className={cn("flex flex-col gap-1", opts.wide ? "sm:col-span-2" : "")}>
      <span className="text-sm font-medium text-deep">{label}</span>
      <input className={input} inputMode={opts.mode} value={v[k]} onChange={(e) => setV({ ...v, [k]: k === "gstin" ? e.target.value.toUpperCase() : e.target.value })} />
      {opts.hint ? <span className="text-xs text-muted-foreground">{opts.hint}</span> : null}
    </label>
  );
  return (
    <section className="rounded-2xl border bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex gap-3">
          <Receipt aria-hidden className="mt-0.5 size-5 shrink-0 text-royal" />
          <div>
            <h2 className="font-heading font-semibold text-deep">Billing address</h2>
            <p className="text-sm text-muted-foreground">Printed on your bills. Separate from the delivery addresses below and never shown on delivery slips.</p>
          </div>
        </div>
        {initial && !open ? <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-royal hover:underline">Edit</button> : null}
      </div>
      {initial && !open ? (
        <div className="mt-3 text-sm text-deep">
          <p className="font-semibold">{initial.name}</p>
          <p>{[initial.line1, initial.line2].filter(Boolean).join(", ")}</p>
          <p>{initial.city}, {initial.state} – {initial.postal_code}</p>
          {initial.phone ? <p>Phone: {initial.phone}</p> : null}
          {initial.gstin ? <p>GSTIN: {initial.gstin}</p> : null}
        </div>
      ) : (
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await saveBillingAddressAction(v);
              setMsg(r);
              if (r.ok) setOpen(false);
            });
          }}
        >
          {f("name", "Name or company")}
          {f("phone", "Phone (optional)")}
          {f("line1", "Address line 1", { wide: true })}
          {f("line2", "Address line 2 (optional)", { wide: true })}
          {f("city", "Town / city")}
          {f("state", "State")}
          {f("postal_code", "PIN code", { mode: "numeric" })}
          {f("gstin", "GSTIN (optional)", { hint: "Only for registered businesses" })}
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <button disabled={pending} className="inline-flex h-11 items-center gap-2 rounded-full bg-royal px-6 text-sm font-semibold text-white disabled:opacity-60">
              {pending ? <Loader2 className="size-4 animate-spin" /> : null} Save billing address
            </button>
            {initial ? <button type="button" onClick={() => setOpen(false)} className="h-11 rounded-full border px-5 text-sm font-medium">Cancel</button> : null}
            {initial ? (
              <button type="button" disabled={pending} onClick={() => confirm("Remove your billing address?") && start(async () => setMsg(await clearBillingAddressAction()))} className="h-11 rounded-full px-4 text-sm font-medium text-danger hover:bg-danger-soft">Remove</button>
            ) : null}
          </div>
        </form>
      )}
      {msg ? <p role="status" className={cn("mt-3 text-sm", msg.ok ? "text-success" : "text-danger")}>{msg.message}</p> : null}
    </section>
  );
}
