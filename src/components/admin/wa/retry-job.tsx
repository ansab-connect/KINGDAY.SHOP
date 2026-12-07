"use client";

import { retryJobAction } from "@/features/wa/actions";
import { Spin, useAction } from "@/components/admin/wa/ui";

export function RetryJob({ id }: { id: string }) {
  const { pending, msg, run } = useAction();
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" disabled={pending} onClick={() => run(() => retryJobAction(id), "Retried.")} className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-semibold hover:bg-muted">
        <Spin on={pending} /> Retry
      </button>
      {msg && !msg.ok ? <span className="text-xs text-danger">{msg.text}</span> : null}
    </span>
  );
}
