"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { saveContactAction } from "@/features/marketing/contact-actions";
import type { Company } from "@/features/company-shared";
import { cn } from "@/lib/utils";

const FIELDS: { name: keyof Company; label: string; hint?: string; type?: string; wide?: boolean; area?: boolean }[] = [
  { name: "phone", label: "Phone number", hint: "Shown on the website, e.g. +91 97459 39660" },
  { name: "whatsapp", label: "WhatsApp number", hint: "Digits with country code, e.g. 919745939660" },
  { name: "email", label: "Email", type: "email" },
  { name: "hours", label: "Working hours", hint: "e.g. Mon–Sat 9:30 AM – 8:00 PM, Sunday closed" },
  { name: "address", label: "Address", wide: true, area: true },
  { name: "maps_url", label: "Google Maps link", hint: "Open the shop in Google Maps → Share → Copy link", wide: true, type: "url" },
  { name: "instagram", label: "Instagram (handle or link)" },
  { name: "facebook", label: "Facebook page link", type: "url" },
  { name: "youtube", label: "YouTube link", type: "url" },
  { name: "linkedin", label: "LinkedIn link", type: "url" },
  { name: "x", label: "X (Twitter) link", type: "url" },
];

export function ContactSettingsForm({ initial }: { initial: Company }) {
  const [v, setV] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.name, String(initial[f.name] ?? "")])));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <form
      className="grid gap-4 md:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        setMsg(null);
        start(async () => {
          const r = await saveContactAction(v);
          setMsg(r.ok ? { ok: true, text: "Saved. The footer, Contact page and WhatsApp buttons use these now." } : { ok: false, text: r.error ?? "Couldn't save." });
        });
      }}
    >
      {FIELDS.map((f) => (
        <label key={f.name} className={cn("flex flex-col gap-1.5", f.wide ? "md:col-span-2" : "")}>
          <span className="text-sm font-medium text-deep">{f.label}</span>
          {f.area ? (
            <textarea rows={2} className="rounded-lg border bg-white px-3 py-2 text-sm" value={v[f.name]} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} />
          ) : (
            <input type={f.type ?? "text"} className="h-10 rounded-lg border bg-white px-3 text-sm" value={v[f.name]} onChange={(e) => setV({ ...v, [f.name]: e.target.value })} />
          )}
          {f.hint ? <span className="text-xs text-muted-foreground">{f.hint}</span> : null}
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <button disabled={pending} className="inline-flex h-10 items-center gap-2 rounded-lg bg-royal px-5 text-sm font-semibold text-white disabled:opacity-50">
          {pending ? <Loader2 className="size-4 animate-spin" /> : null} Save contact settings
        </button>
        <a href="/contact" target="_blank" className="text-sm font-semibold text-royal hover:underline">View Contact page</a>
        {msg ? <p role="status" className={cn("text-sm", msg.ok ? "text-success" : "text-danger")}>{msg.text}</p> : null}
      </div>
    </form>
  );
}
