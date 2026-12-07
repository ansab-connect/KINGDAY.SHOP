import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { AiSettingsForm } from "@/components/admin/wa/settings-form";
import { RetryJob } from "@/components/admin/wa/retry-job";
import { timeAgo } from "@/components/admin/wa/shared";
import { getAiSettings } from "@/features/wa/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Main Number Notifications" };

async function Content() {
  const supabase = await createClient();
  const [s, { data }] = await Promise.all([
    getAiSettings(),
    supabase.from("wa_jobs").select("id, contact_id, payload, status, last_error, created_at, wa_contacts(name, profile_name, wa_id)").eq("kind", "lead_report").order("created_at", { ascending: false }).limit(50),
  ]);
  const jobs = (data ?? []) as unknown as { id: string; contact_id: string; payload: { stage?: string; handover?: boolean }; status: string; last_error: string | null; created_at: string; wa_contacts: { name: string | null; profile_name: string | null; wa_id: string } | null }[];
  return (
    <>
      <PageHeader title="Main Number Notifications" description="Lead alerts sent from the AI number to the KING DAY main WhatsApp number." />
      <AiSettingsForm initial={s} part="main_number" />
      <section className="mt-6 rounded-2xl border bg-white shadow-card">
        <h2 className="border-b px-4 py-3 font-heading font-semibold text-deep">Recent lead alerts</h2>
        {jobs.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No alerts yet.</p> : null}
        <ul className="divide-y text-sm">
          {jobs.map((j) => (
            <li key={j.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <Link href={`/admin/ai-management/inbox/${j.contact_id}`} className="font-medium text-deep hover:underline">{j.wa_contacts?.name || j.wa_contacts?.profile_name || `+${j.wa_contacts?.wa_id ?? ""}`}</Link>
              <span className="text-xs">{j.payload.handover ? "Needs a person" : j.payload.stage ?? ""}</span>
              <span className={`text-xs font-semibold ${j.status === "done" && j.last_error?.startsWith("report sent") ? "text-success" : j.status === "pending" || j.status === "running" ? "text-info" : "text-danger"}`}>{j.status === "done" ? j.last_error : j.status}</span>
              <span className="ml-auto text-xs text-muted-foreground">{timeAgo(j.created_at)}</span>
              {j.status === "failed" || (j.status === "done" && !j.last_error?.startsWith("report sent")) ? <RetryJob id={j.id} /> : null}
            </li>
          ))}
        </ul>
      </section>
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
