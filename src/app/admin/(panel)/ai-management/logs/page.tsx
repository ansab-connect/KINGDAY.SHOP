import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { RetryJob } from "@/components/admin/wa/retry-job";
import { Pager, timeAgo } from "@/components/admin/wa/shared";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "AI System Logs" };

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(Array.isArray(sp.page) ? sp.page[0] : sp.page) || 1);
  const level = (Array.isArray(sp.level) ? sp.level[0] : sp.level) ?? "";
  const supabase = await createClient();
  let q = supabase.from("ai_logs").select("id, level, source, message, created_at", { count: "exact" });
  if (["info", "warn", "error"].includes(level)) q = q.eq("level", level);
  const [{ data, count }, { data: failed }] = await Promise.all([
    q.order("created_at", { ascending: false }).range((page - 1) * 50, page * 50 - 1),
    supabase.from("wa_jobs").select("id, kind, last_error, updated_at").eq("status", "failed").order("updated_at", { ascending: false }).limit(20),
  ]);
  const rows = (data ?? []) as { id: number; level: string; source: string; message: string; created_at: string }[];
  const fails = (failed ?? []) as { id: string; kind: string; last_error: string | null; updated_at: string }[];
  return (
    <>
      <PageHeader title="System Logs" description="Errors and events of the WhatsApp worker (kept 30 days)." actions={
        <form className="flex gap-2"><select name="level" defaultValue={level} className="h-10 rounded-lg border bg-white px-3 text-sm" aria-label="Level"><option value="">All</option><option value="error">Errors</option><option value="warn">Warnings</option><option value="info">Info</option></select><button className="h-10 rounded-lg border bg-white px-3 text-sm font-semibold">Filter</button></form>
      } />
      {fails.length ? (
        <section className="mb-4 rounded-2xl border border-danger/30 bg-white p-4 shadow-card">
          <h2 className="font-heading font-semibold text-danger">Failed jobs</h2>
          <ul className="mt-2 divide-y text-sm">{fails.map((f) => <li key={f.id} className="flex flex-wrap items-center gap-2 py-1.5"><b>{f.kind}</b><span className="flex-1 text-xs">{f.last_error}</span><span className="text-xs text-muted-foreground">{timeAgo(f.updated_at)}</span><RetryJob id={f.id} /></li>)}</ul>
        </section>
      ) : null}
      <div className="overflow-x-auto rounded-2xl border bg-white shadow-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground uppercase"><tr><th className="px-4 py-2">When</th><th className="px-3 py-2">Level</th><th className="px-3 py-2">Source</th><th className="px-3 py-2">Message</th></tr></thead>
          <tbody className="divide-y">
            {rows.map((r) => <tr key={r.id}><td className="px-4 py-2 text-xs whitespace-nowrap text-muted-foreground">{new Date(r.created_at).toLocaleString("en-IN")}</td><td className={`px-3 py-2 text-xs font-semibold ${r.level === "error" ? "text-danger" : r.level === "warn" ? "text-warning" : "text-muted-foreground"}`}>{r.level}</td><td className="px-3 py-2 text-xs">{r.source}</td><td className="px-3 py-2 text-xs">{r.message}</td></tr>)}
            {rows.length === 0 ? <tr><td colSpan={4} className="p-4 text-center text-muted-foreground">No logs.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <Pager page={page} total={count ?? 0} size={50} base="/admin/ai-management/logs" params={{ level }} />
    </>
  );
}

export default function Page(props: PageProps<"/admin/ai-management/logs">) {
  return (
    <StaffOnly module="whatsapp">
      <Content searchParams={props.searchParams} />
    </StaffOnly>
  );
}
