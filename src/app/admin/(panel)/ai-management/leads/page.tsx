import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { displayName, ScoreBar, timeAgo } from "@/components/admin/wa/shared";
import { StageSelect } from "@/components/admin/wa/stage-select";
import { STAGE_LABEL, STAGES, type Stage } from "@/features/wa/settings";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Lead Management" };

async function Content() {
  const supabase = await createClient();
  const cols = await Promise.all(
    STAGES.map(async (s) => {
      const { data, count } = await supabase.from("wa_contacts").select("id, wa_id, name, profile_name, score, last_contact_at, follow_up_at, intent", { count: "exact" }).eq("stage", s).order("score", { ascending: false }).order("last_contact_at", { ascending: false }).limit(20);
      return { stage: s as Stage, total: count ?? 0, rows: (data ?? []) as { id: string; wa_id: string; name: string | null; profile_name: string | null; score: number; last_contact_at: string; follow_up_at: string | null; intent: string | null }[] };
    }),
  );
  return (
    <>
      <PageHeader title="Lead Management" description="Leads by category, highest score first. Changing a category by hand locks it so the AI doesn't move it back." />
      <div className="flex gap-3 overflow-x-auto pb-3">
        {cols.map((c) => (
          <section key={c.stage} className="flex w-64 shrink-0 flex-col rounded-2xl border bg-muted/30">
            <h2 className="flex items-center justify-between border-b px-3 py-2 text-sm font-semibold text-deep">{STAGE_LABEL[c.stage]} <span className="text-xs text-muted-foreground">{c.total}</span></h2>
            <ul className="flex flex-col gap-2 p-2">
              {c.rows.map((r) => (
                <li key={r.id} className="rounded-xl border bg-white p-2.5 shadow-sm">
                  <Link href={`/admin/ai-management/inbox/${r.id}`} className="block text-sm font-medium text-deep hover:underline">{displayName(r)}</Link>
                  <div className="mt-1 flex items-center justify-between"><ScoreBar score={r.score} /><span className="text-[11px] text-muted-foreground">{timeAgo(r.last_contact_at)}</span></div>
                  {r.intent === "needs_human" ? <p className="text-[11px] font-semibold text-danger">wants a person</p> : null}
                  {r.follow_up_at ? <p className="text-[11px] text-gold-700">Follow up {new Date(r.follow_up_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</p> : null}
                  <div className="mt-1.5"><StageSelect id={r.id} stage={c.stage} /></div>
                </li>
              ))}
              {c.total > c.rows.length ? <Link className="px-1 text-xs font-semibold text-royal" href={`/admin/ai-management/crm?stage=${c.stage}`}>See all {c.total} →</Link> : null}
            </ul>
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
