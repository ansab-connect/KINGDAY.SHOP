import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { Stat, daysAgoIso } from "@/components/admin/wa/shared";
import { messageStats } from "@/features/wa/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "AI Analytics" };

async function Content() {
  const supabase = await createClient();
  const [m, { data }] = await Promise.all([messageStats(30), supabase.from("wa_contacts").select("language, intent, interests, stage, visit_count").gte("last_contact_at", daysAgoIso(30)).limit(20000)]);
  const rows = (data ?? []) as { language: string; intent: string | null; interests: Record<string, { name?: string }>; stage: string; visit_count: number }[];
  const count = (f: (r: (typeof rows)[number]) => string | null) => Object.entries(rows.reduce<Record<string, number>>((a, r) => { const k = f(r); if (k) a[k] = (a[k] ?? 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);
  const products = Object.entries(rows.flatMap((r) => Object.values(r.interests ?? {}).map((i) => i.name ?? "Product")).reduce<Record<string, number>>((a, n) => ((a[n] = (a[n] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const max = Math.max(1, ...m.perDay.map(([, n]) => n));
  const handled = m.ai + m.system;
  return (
    <>
      <PageHeader title="AI Analytics" description="Last 30 days of WhatsApp activity." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Customer messages" value={m.inbound} />
        <Stat label="AI replies" value={m.ai} />
        <Stat label="Staff replies" value={m.staff} />
        <Stat label="Automation messages" value={m.automation} />
        <Stat label="Failed sends" value={m.failed} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Answered automatically: {m.inbound ? Math.round((handled / Math.max(1, handled + m.staff)) * 100) : 0}% of replies · returning customers: {rows.filter((r) => r.visit_count > 1).length}</p>
      <section className="mt-6 rounded-2xl border bg-white p-4 shadow-card">
        <h2 className="font-heading font-semibold text-deep">Customer messages per day</h2>
        <div className="mt-3 flex h-32 items-end gap-1" role="img" aria-label="Messages per day">
          {m.perDay.map(([d, n]) => <span key={d} title={`${d}: ${n}`} className="flex-1 rounded-t bg-royal" style={{ height: `${(n / max) * 100}%` }} />)}
          {m.perDay.length === 0 ? <p className="text-sm text-muted-foreground">No messages yet.</p> : null}
        </div>
      </section>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {[{ t: "Top interested products", rows: products }, { t: "Languages", rows: count((r) => r.language) }, { t: "Intents", rows: count((r) => r.intent) }].map((b) => (
          <section key={b.t} className="rounded-2xl border bg-white p-4 shadow-card">
            <h2 className="font-heading font-semibold text-deep">{b.t}</h2>
            <ul className="mt-2 divide-y text-sm">{b.rows.length ? b.rows.map(([k, n]) => <li key={k} className="flex justify-between py-1.5"><span>{k}</span><b>{n}</b></li>) : <li className="py-1.5 text-muted-foreground">-</li>}</ul>
          </section>
        ))}
      </div>
    </>
  );
}

export default function Page() {
  return (
    <StaffOnly module="whatsapp">
      <Content />
    </StaffOnly>
  );
}
