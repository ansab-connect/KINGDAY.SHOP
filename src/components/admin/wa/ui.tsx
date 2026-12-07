"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export const inputCls = "h-10 w-full rounded-lg border bg-white px-3 text-sm outline-none focus:border-royal-300 focus:ring-3 focus:ring-royal-100";
export const areaCls = "w-full rounded-lg border bg-white px-3 py-2 text-sm outline-none focus:border-royal-300 focus:ring-3 focus:ring-royal-100";
export const btnCls = "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-royal px-4 text-sm font-semibold text-white hover:bg-royal-800 disabled:opacity-60";
export const btnOutline = "inline-flex h-10 items-center justify-center gap-2 rounded-lg border bg-white px-4 text-sm font-semibold text-deep hover:bg-muted disabled:opacity-60";
export const btnDanger = "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-danger/30 bg-white px-4 text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-60";

type Res = { ok: boolean; error?: string };

/** Runs a server action, shows the result, refreshes the page data on success. */
export function useAction() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<Res>, okText = "Saved.", after?: (r: Res) => void) =>
    start(async () => {
      setMsg(null);
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error ?? "Something went wrong." });
      if (r.ok) router.refresh();
      after?.(r);
    });
  return { pending, msg, setMsg, run };
}

export function Status({ msg }: { msg: { ok: boolean; text: string } | null }) {
  if (!msg) return null;
  return (
    <p role="status" className={cn("text-sm font-medium", msg.ok ? "text-success" : "text-danger")}>
      {msg.text}
    </p>
  );
}

export function Spin({ on }: { on: boolean }) {
  return on ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null;
}

export function Field({ label, hint, children, className }: { label: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1 text-sm", className)}>
      <span className="font-medium text-deep">{label}</span>
      {children}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 accent-[var(--color-royal,#3b2a8f)]" />
      <span>
        <span className="font-medium text-deep">{label}</span>
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
}

export function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border bg-white p-4 shadow-card sm:p-5">
      <h2 className="font-heading text-base font-semibold text-deep">{title}</h2>
      {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      <div className="mt-4 flex flex-col gap-3">{children}</div>
    </section>
  );
}
