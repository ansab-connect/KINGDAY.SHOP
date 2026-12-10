"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { cancelAdvanceAction } from "@/features/billing/actions";

/** Refund / mistake: cancels the advance and takes its money back out of cash/bank. */
export function CancelAdvance({ id }: { id: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-xs font-medium text-danger hover:underline">
        Cancel / refund
      </button>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason" aria-label="Reason for cancelling" className="h-8 w-36 rounded-md border px-2 text-xs" />
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await cancelAdvanceAction(id, reason);
            if (!r.ok) return setError(r.error);
            router.refresh();
          })
        }
        className="inline-flex h-8 items-center gap-1 rounded-md bg-danger px-2 text-xs font-semibold text-white disabled:opacity-60"
      >
        {pending ? <Loader2 aria-hidden className="size-3 animate-spin" /> : null} Confirm
      </button>
      <button type="button" onClick={() => setOpen(false)} className="text-xs text-muted-foreground">Keep</button>
      {error ? <span className="w-full text-xs text-danger">{error}</span> : null}
    </span>
  );
}
