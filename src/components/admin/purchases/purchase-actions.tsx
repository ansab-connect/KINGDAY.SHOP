"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { cancelPurchaseInvoiceAction, setItcStatusAction } from "@/features/purchases/actions";

export function CancelPurchaseButton({ id, label }: { id: string; label: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <span className="flex flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          const reason = prompt(`Cancel ${label}? It stays on record as cancelled, any stock it added is taken back, and it leaves the registers. Reason:`);
          if (reason?.trim()) start(async () => setMsg(await cancelPurchaseInvoiceAction(id, reason)));
        }}
        className="inline-flex h-10 items-center justify-center rounded-lg border border-danger/40 px-4 text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : "Cancel purchase"}
      </button>
      {msg ? <span role="status" className={msg.ok ? "text-xs text-success" : "text-xs text-danger"}>{msg.message}</span> : null}
    </span>
  );
}

/** Input tax credit is never assumed: Accounts marks each GST purchase after checking it. */
export function ItcStatusSelect({ id, value }: { id: string; value: string }) {
  const [v, setV] = useState(value);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted-foreground">Input tax credit (ITC)</span>
      <select
        value={v}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as "unreviewed" | "eligible" | "ineligible";
          setV(next);
          start(async () => {
            const r = await setItcStatusAction(id, next);
            setMsg(r.ok ? "Saved" : r.message);
          });
        }}
        className="h-9 rounded-lg border bg-white px-2 text-sm"
      >
        <option value="unreviewed">Not reviewed yet</option>
        <option value="eligible">Eligible (checked)</option>
        <option value="ineligible">Not eligible</option>
      </select>
      {msg ? <span className="text-xs text-muted-foreground">{msg}</span> : null}
    </label>
  );
}
