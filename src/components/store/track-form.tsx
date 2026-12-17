"use client";

import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { trackOrderAction, type TrackState } from "@/features/shipping/track-actions";

const input = "h-11 w-full rounded-lg border bg-white px-3 text-base text-deep outline-none focus-visible:border-royal focus-visible:ring-2 focus-visible:ring-royal/20";

const when = (v: string) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
};

export function TrackForm() {
  const params = useSearchParams();
  const [state, action, pending] = useActionState<TrackState, FormData>(trackOrderAction, {});
  const r = state.result;
  return (
    <div className="flex flex-col gap-6">
      <form action={action} className="grid gap-3 rounded-2xl border bg-white p-5 shadow-card sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="flex flex-col gap-1.5 text-sm font-medium text-deep">
          Order number
          <input name="order" required maxLength={40} defaultValue={params.get("order") ?? ""} placeholder="e.g. KD-10234" className={input} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-deep">
          Phone number used on the order
          <input name="phone" required inputMode="tel" maxLength={14} autoComplete="tel" placeholder="10-digit mobile" className={input} />
        </label>
        <button type="submit" disabled={pending} className="h-11 rounded-lg bg-royal px-5 text-sm font-semibold text-white hover:bg-royal-800 disabled:opacity-60">
          {pending ? "Checking…" : "Track order"}
        </button>
      </form>
      {state.error ? <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{state.error}</p> : null}
      {r ? (
        <section className="rounded-2xl border bg-white p-5 shadow-card" aria-live="polite">
          <p className="text-sm text-muted-foreground">Order {r.orderNumber}{r.awb ? ` · ${r.carrier} AWB ${r.awb}` : ""}</p>
          <p className="mt-1 font-heading text-xl font-bold capitalize text-deep">{r.status || "Booked"}</p>
          {r.link ? (
            <a href={r.link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex h-9 items-center rounded-lg border border-royal-200 px-3 text-sm font-semibold text-royal hover:bg-royal-50">
              Track on {r.carrier || "courier"} website{r.awb ? ` (AWB ${r.awb})` : ""}
            </a>
          ) : null}
          {r.location || r.at ? <p className="text-sm text-muted-foreground">{[r.location, r.at && when(r.at)].filter(Boolean).join(" · ")}</p> : null}
          {r.scans.length ? (
            <ol className="mt-4 flex flex-col gap-3 border-l-2 border-royal-200 pl-4 text-sm">
              {r.scans.map((s, i) => (
                <li key={i}>
                  <p className="font-medium text-deep">{s.note || s.status}</p>
                  <p className="text-xs text-muted-foreground">{[s.location, s.at && when(s.at)].filter(Boolean).join(" · ")}</p>
                </li>
              ))}
            </ol>
          ) : r.awb && !r.live ? (
            <p className="mt-3 text-sm text-muted-foreground">Live updates appear here once the courier picks up the parcel.</p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
