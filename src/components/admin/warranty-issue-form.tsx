"use client";

import { useState, useTransition } from "react";
import { issueWarrantyAction } from "@/features/orders/warranty-actions";

export type WarrantyRow = { id: string; name: string; label: string; months: number; start: string };
const PERIODS = [0, 1, 3, 6, 12, 18, 24, 36, 60];
const input = "h-9 rounded-lg border bg-white px-2 text-sm";

/** Admin order (delivered): issue each item's warranty with its start date and period. */
export function WarrantyIssueForm({ orderId, rows }: { orderId: string; rows: WarrantyRow[] }) {
  const [r, setR] = useState(rows);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const set = (i: number, patch: Partial<WarrantyRow>) => setR(r.map((x, n) => (n === i ? { ...x, ...patch } : x)));
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => setMsg(await issueWarrantyAction({ orderId, items: r.map(({ id, label, months, start }) => ({ id, label, months, start })) })));
      }}
    >
      {r.map((x, i) => (
        <fieldset key={x.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[2fr_1fr_1fr]">
          <legend className="px-1 text-sm font-semibold text-deep">{x.name}</legend>
          <label className="flex flex-col gap-1 text-xs font-semibold">Warranty (what it covers)<input className={input} value={x.label} placeholder="e.g. 6 Months Limited Battery Warranty" onChange={(e) => set(i, { label: e.target.value })} /></label>
          <label className="flex flex-col gap-1 text-xs font-semibold">Period
            <select className={input} value={x.months} onChange={(e) => set(i, { months: Number(e.target.value) })}>
              {[...new Set([...PERIODS, x.months])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m === 0 ? "No warranty" : m % 12 === 0 ? `${m / 12} year${m > 12 ? "s" : ""}` : `${m} month${m > 1 ? "s" : ""}`}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold">Starts on<input type="date" className={input} value={x.start} onChange={(e) => set(i, { start: e.target.value })} /></label>
        </fieldset>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="h-9 rounded-lg bg-royal px-4 text-sm font-semibold text-white disabled:opacity-60">{pending ? "Saving…" : "Issue warranty"}</button>
        {msg ? <p role="status" className={msg.ok ? "text-sm text-success" : "text-sm text-danger"}>{msg.message}</p> : null}
      </div>
    </form>
  );
}
