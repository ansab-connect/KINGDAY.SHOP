import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { Stat, istToday } from "@/components/admin/wa/shared";
import { getAiSettings, usageSince } from "@/features/wa/queries";

export const metadata: Metadata = { title: "Token Usage" };

async function Content() {
  const [rows, s] = await Promise.all([usageSince(30), getAiSettings()]);
  const today = istToday();
  const sum = (f: (r: (typeof rows)[number]) => number, only?: (r: (typeof rows)[number]) => boolean) => rows.filter(only ?? (() => true)).reduce((a, r) => a + Number(f(r)), 0);
  const usd = (micro: number) => `$${(micro / 1_000_000).toFixed(2)}`;
  const byDay = Object.entries(rows.reduce<Record<string, { calls: number; tin: number; tout: number; cost: number }>>((a, r) => {
    const d = (a[r.day] ??= { calls: 0, tin: 0, tout: 0, cost: 0 });
    d.calls += r.calls; d.tin += Number(r.tokens_in); d.tout += Number(r.tokens_out); d.cost += Number(r.est_cost_micro);
    return a;
  }, {})).sort((a, b) => b[0].localeCompare(a[0]));
  return (
    <>
      <PageHeader title="Token Usage" description="AI calls and tokens (free Gemini tier = ₹0). 'If paid' shows what the same use would cost on a paid plan — no paid plan is active." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="AI calls today" value={`${sum((r) => r.calls, (r) => r.day === today)} / ${s.agent.daily_ai_limit}`} />
        <Stat label="Calls (30 days)" value={sum((r) => r.calls)} />
        <Stat label="Tokens (30 days)" value={(sum((r) => r.tokens_in) + sum((r) => r.tokens_out)).toLocaleString("en-IN")} />
        <Stat label="If paid (30 days)" value={usd(sum((r) => r.est_cost_micro))} hint="Actual cost on free tier: ₹0" />
      </div>
      <div className="mt-6 overflow-x-auto rounded-2xl border bg-white shadow-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground uppercase"><tr><th className="px-4 py-2">Day</th><th className="px-3 py-2 text-right">Calls</th><th className="px-3 py-2 text-right">Tokens in</th><th className="px-3 py-2 text-right">Tokens out</th><th className="px-3 py-2 text-right">Avg / call</th><th className="px-3 py-2 text-right">If paid</th></tr></thead>
          <tbody className="divide-y">
            {byDay.map(([d, v]) => <tr key={d}><td className="px-4 py-2">{d}</td><td className="px-3 py-2 text-right">{v.calls}</td><td className="px-3 py-2 text-right">{v.tin.toLocaleString("en-IN")}</td><td className="px-3 py-2 text-right">{v.tout.toLocaleString("en-IN")}</td><td className="px-3 py-2 text-right">{Math.round((v.tin + v.tout) / Math.max(1, v.calls))}</td><td className="px-3 py-2 text-right">{usd(v.cost)}</td></tr>)}
            {byDay.length === 0 ? <tr><td colSpan={6} className="p-4 text-center text-muted-foreground">No AI calls yet.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">By feature: {Object.entries(rows.reduce<Record<string, number>>((a, r) => ((a[r.feature] = (a[r.feature] ?? 0) + r.calls), a), {})).map(([k, n]) => `${k} ${n}`).join(" · ") || "-"}</p>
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
