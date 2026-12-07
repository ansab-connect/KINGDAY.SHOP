import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { daysAgoIso } from "@/components/admin/wa/shared";
import { waStaff } from "@/features/wa/queries";
import { createClient } from "@/lib/supabase/server";
import { formatPaise } from "@/lib/format";

export const metadata: Metadata = { title: "AI Staff Management" };

async function Content() {
  const supabase = await createClient();
  const [staff, { data }, { data: replies }] = await Promise.all([
    waStaff(),
    supabase.from("wa_contacts").select("assigned_to, stage, sale_amount").not("assigned_to", "is", null),
    supabase.from("wa_messages").select("created_by").eq("sender", "staff").gt("created_at", daysAgoIso(30)).limit(20000),
  ]);
  const rows = (data ?? []) as { assigned_to: string; stage: string; sale_amount: number | null }[];
  const sent = (replies ?? []) as { created_by: string | null }[];
  return (
    <>
      <PageHeader title="AI Staff Management" description="Who handles WhatsApp leads. Give a staff member access with the 'AI WhatsApp & Leads' permission in Permissions / Staff Management." actions={<Link href="/admin/staff" className="inline-flex h-10 items-center rounded-lg border bg-white px-3 text-sm font-semibold">Staff Management →</Link>} />
      <div className="overflow-x-auto rounded-2xl border bg-white shadow-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground uppercase"><tr><th className="px-4 py-2">Staff</th><th className="px-3 py-2 text-right">Assigned leads</th><th className="px-3 py-2 text-right">Open hot / ready</th><th className="px-3 py-2 text-right">Converted</th><th className="px-3 py-2 text-right">Sales</th><th className="px-3 py-2 text-right">Replies (30 d)</th></tr></thead>
          <tbody className="divide-y">
            {staff.map((s) => {
              const mine = rows.filter((r) => r.assigned_to === s.id);
              return (
                <tr key={s.id}>
                  <td className="px-4 py-2 font-medium text-deep"><Link className="hover:underline" href={`/admin/ai-management/crm?assigned=${s.id}`}>{s.name}</Link></td>
                  <td className="px-3 py-2 text-right">{mine.length}</td>
                  <td className="px-3 py-2 text-right">{mine.filter((r) => r.stage === "hot" || r.stage === "ready").length}</td>
                  <td className="px-3 py-2 text-right">{mine.filter((r) => r.stage === "converted").length}</td>
                  <td className="px-3 py-2 text-right">{formatPaise(mine.reduce((a, r) => a + (r.sale_amount ?? 0), 0))}</td>
                  <td className="px-3 py-2 text-right">{sent.filter((m) => m.created_by === s.id).length}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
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
