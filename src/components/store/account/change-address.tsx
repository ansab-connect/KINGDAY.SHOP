"use client";

import { useState, useTransition } from "react";
import { changeOrderAddressAction } from "@/features/orders/address-actions";

type Addr = { full_name: string; phone: string; line1: string; line2: string; landmark: string; city: string; state: string; postal_code: string };
const input = "h-10 w-full rounded-lg border bg-white px-3 text-sm";

/** My Orders: change the delivery address until the order is shipped. */
export function ChangeAddress({ orderId, address }: { orderId: string; address: Record<string, string | null> | null }) {
  const init: Addr = { full_name: "", phone: "", line1: "", line2: "", landmark: "", city: "", state: "", postal_code: "" };
  for (const k of Object.keys(init) as (keyof Addr)[]) init[k] = String(address?.[k] ?? "");
  const [open, setOpen] = useState(false);
  const [a, setA] = useState(init);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="font-medium text-royal hover:underline">Change delivery address</button>;
  const f = (k: keyof Addr, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className="flex flex-col gap-1 text-xs font-semibold text-deep">{label}<input className={input} value={a[k]} onChange={(e) => setA({ ...a, [k]: e.target.value })} {...extra} /></label>
  );
  return (
    <form
      className="mt-2 grid w-full gap-3 rounded-xl border p-4 sm:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await changeOrderAddressAction({ orderId, ...a });
          setMsg(r);
          if (r.ok) setOpen(false);
        });
      }}
    >
      {f("full_name", "Name")}
      {f("phone", "Mobile", { inputMode: "tel", maxLength: 10 })}
      <div className="sm:col-span-2">{f("line1", "House / street")}</div>
      {f("line2", "Area (optional)")}
      {f("landmark", "Landmark (optional)")}
      {f("city", "City")}
      {f("state", "State")}
      {f("postal_code", "PIN code", { inputMode: "numeric", maxLength: 6 })}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className="h-10 rounded-full bg-royal px-5 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : "Save address"}</button>
        <button type="button" onClick={() => setOpen(false)} className="text-sm font-medium text-muted-foreground">Cancel</button>
        {msg ? <p role="status" className={msg.ok ? "text-sm text-success" : "text-sm text-danger"}>{msg.message}</p> : null}
      </div>
    </form>
  );
}
