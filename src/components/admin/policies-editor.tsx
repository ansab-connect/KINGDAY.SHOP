"use client";

import { useState, useTransition } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { savePolicyAction } from "@/features/marketing/policy-actions";
import { POLICY_MAX, POLICY_PAGES, POLICY_SLUGS, type Policies, type PolicySlug } from "@/features/marketing/policies-config";
import { cn } from "@/lib/utils";

/** Website → Policies: one tab per policy, plain text, saved one at a time. */
export function PoliciesEditor({ initial }: { initial: Policies }) {
  const [slug, setSlug] = useState<PolicySlug>("shipping");
  const [text, setText] = useState<Record<PolicySlug, string>>(() => Object.fromEntries(POLICY_SLUGS.map((s) => [s, initial[s].body])) as Record<PolicySlug, string>);
  const [saved, setSaved] = useState<Record<PolicySlug, string>>(() => Object.fromEntries(POLICY_SLUGS.map((s) => [s, initial[s].body])) as Record<PolicySlug, string>);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = text[slug].trim() !== saved[slug].trim();

  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" className="flex flex-wrap gap-2">
        {POLICY_SLUGS.map((s) => (
          <button
            key={s}
            role="tab"
            type="button"
            aria-selected={s === slug}
            onClick={() => {
              setSlug(s);
              setMsg(null);
            }}
            className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold", s === slug ? "border-royal bg-royal text-white" : "bg-white text-deep hover:bg-muted")}
          >
            {POLICY_PAGES[s].title}
            {saved[s].trim() ? null : <span className={cn("rounded-full px-1.5 text-[10px] font-bold uppercase", s === slug ? "bg-white/20" : "bg-warning-soft text-warning")}>empty</span>}
          </button>
        ))}
      </div>

      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setMsg(null);
          const body = text[slug];
          start(async () => {
            const r = await savePolicyAction(slug, body);
            if (r.ok) setSaved((v) => ({ ...v, [slug]: body }));
            setMsg(r.ok ? { ok: true, text: `Saved. The ${POLICY_PAGES[slug].title} page shows this now.` } : { ok: false, text: r.error ?? "Couldn't save." });
          });
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-deep">{POLICY_PAGES[slug].title}</span>
          <textarea
            rows={18}
            maxLength={POLICY_MAX}
            value={text[slug]}
            onChange={(e) => setText({ ...text, [slug]: e.target.value })}
            placeholder={"## Delivery areas\nWe deliver across Kerala.\n\n## Charges\n- Free delivery above Rs 4,000\n- Rs 99 below that"}
            className="rounded-lg border bg-white px-3 py-2 font-mono text-sm leading-relaxed"
          />
          <span className="text-xs text-muted-foreground">
            Leave a blank line between paragraphs. Start a line with <b>## </b> for a heading and <b>- </b> for a bullet point. While a policy is empty, the website says it is being finalised.
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending || !dirty} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-5 text-sm font-semibold text-white disabled:opacity-50">
            {pending ? <Loader2 className="size-4 animate-spin" /> : null} Save {POLICY_PAGES[slug].title}
          </button>
          <a href={`/policies/${slug}`} target="_blank" className="inline-flex items-center gap-1 text-sm font-semibold text-royal hover:underline">
            View page <ExternalLink className="size-3.5" />
          </a>
          {msg ? <p role="status" className={cn("text-sm", msg.ok ? "text-success" : "text-danger")}>{msg.text}</p> : null}
        </div>
      </form>
    </div>
  );
}
