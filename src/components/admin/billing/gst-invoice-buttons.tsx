"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { cancelGstInvoiceAction, createDirectGstDraftAction, createGstDraftAction } from "@/features/billing/gst-invoice-actions";

export function CreateGstDraftButton({ orderId, label = "Make GST tax invoice" }: { orderId: string; label?: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <button type="button" disabled={pending} onClick={() => start(async () => { const r = await createGstDraftAction(orderId); setMsg(r.ok ? null : r.message); })} className="inline-flex h-10 w-fit items-center gap-2 rounded-lg bg-royal px-4 text-sm font-semibold text-white disabled:opacity-60">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} {label}
      </button>
      {msg ? <p className="text-sm text-danger">{msg}</p> : null}
    </div>
  );
}

export function CancelGstInvoiceButton({ id, number }: { id: string; number: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          const reason = prompt(`Cancel ${number}? It stays on record as cancelled and leaves GST Returns. Reason:`);
          if (reason) start(async () => setMsg(await cancelGstInvoiceAction(id, reason)));
        }}
        className="inline-flex h-9 items-center rounded-lg border border-danger/40 px-3 text-xs font-semibold text-danger hover:bg-danger-soft disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : "Cancel invoice"}
      </button>
      {msg ? <span className={msg.ok ? "text-xs text-success" : "text-xs text-danger"}>{msg.message}</span> : null}
    </>
  );
}

/** GST section: start a GST bill that is not tied to a website order. */
export function NewDirectGstBillButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await createDirectGstDraftAction();
            if (r.ok && r.id) router.push(`/admin/accounts/gst-invoices/${r.id}`);
            else setMsg(r.message);
          })
        }
        className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-4 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />} New GST bill
      </button>
      {msg ? <span role="alert" className="text-xs text-danger">{msg}</span> : null}
    </span>
  );
}
