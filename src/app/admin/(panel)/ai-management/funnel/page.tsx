import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { Stat, daysAgoIso } from "@/components/admin/wa/shared";
import { createClient } from "@/lib/supabase/server";
import { formatPaise } from "@/lib/format";

export const metadata: Metadata = { title: "Sales Funnel" };

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const days = Math.min(365, Math.max(1, Number(Array.isArray(sp.days) ? sp.days[0] : sp.days) || 30));
  const supabase = await createClient();
  const { data } = await supabase.from("wa_contacts").select("stage, score, sale_amount, last_reported_stage, signals").gte("first_contact_at", daysAgoIso(days)).limit(20000);
  const rows = (data ?? []) as { stage: string; score: number; sale_amount: number | null; last_reported_stage: string | null; signals: Record<string, unknown> }[];
  const total = rows.length;
  // A lead "reached" a level if it is there now or went further (converted counts for all).
  const reached = (lvl: number) => rows.filter((r) => ({ new: 0, follow_up: 1, lost: 0, interested: 1, hot: 2, ready: 3, converted: 4 }[r.stage] ?? 0) >= lvl || ({ interested: 1, hot: 2, ready: 3 }[r.last_reported_stage ?? ""] ?? 0) >= lvl).length;
  const steps = [
    { label: "All enquiries", n: total },
    { label: "Interested", n: reached(1) },
    { label: "Hot", n: reached(2) },
    { label: "Ready to buy", n: reached(3) },
    { label: "Converted", n: reached(4) },
  ];
  const revenue = rows.reduce((a, r) => a + (r.sale_amount ?? 0), 0);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "-");
  return (
    <>
      <PageHeader title="Sales Funnel" description={`WhatsApp leads that started in the last ${days} days.`} actions={
        <form className="flex gap-2"><select name="days" defaultValue={String(days)} className="h-10 rounded-lg border bg-white px-3 text-sm" aria-label="Period"><option value="7">7 days</option><option value="30">30 days</option><option value="90">90 days</option><option value="365">1 year</option></select><button className="h-10 rounded-lg border bg-white px-3 text-sm font-semibold">Show</button></form>
      } />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Leads" value={total} />
        <Stat label="Conversion" value={pct(steps[4].n, total)} />
        <Stat label="Sales recorded" value={formatPaise(revenue)} />
        <Stat label="Lost" value={rows.filter((r) => r.stage === "lost").length} />
      </div>
      <section className="mt-6 flex flex-col gap-2 rounded-2xl border bg-white p-4 shadow-card">
        {steps.map((s, i) => (
          <div key={s.label} className="grid grid-cols-[8rem_1fr_6rem] items-center gap-3 text-sm">
            <span className="font-medium text-deep">{s.label}</span>
            <span className="h-7 overflow-hidden rounded-lg bg-muted"><span className="flex h-full items-center rounded-lg bg-royal px-2 text-xs font-semibold text-white" style={{ width: `${total ? Math.max(4, (s.n / total) * 100) : 0}%` }}>{s.n}</span></span>
            <span className="text-right text-xs text-muted-foreground">{i ? `${pct(s.n, steps[i - 1].n)} of previous` : ""}</span>
          </div>
        ))}
      </section>
    </>
  );
}

export default function Page(props: PageProps<"/admin/ai-management/funnel">) {
  return (
    <StaffOnly module="whatsapp">
      <Content searchParams={props.searchParams} />
    </StaffOnly>
  );
}
