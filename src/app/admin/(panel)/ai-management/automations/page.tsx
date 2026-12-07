import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { AiSettingsForm } from "@/components/admin/wa/settings-form";
import { timeAgo } from "@/components/admin/wa/shared";
import { AutomationList, type AutomationTpl } from "@/components/admin/wa/templates";
import { getAllProducts } from "@/features/catalog/queries";
import { getAiSettings } from "@/features/wa/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Automation Center" };

async function Content() {
  const supabase = await createClient();
  const [s, { data: tpl }, { data: jobs }, products] = await Promise.all([
    getAiSettings(),
    supabase.from("wa_templates").select("id, name, automation, is_active, body, config, meta_template_name, meta_language").eq("kind", "automation").order("created_at"),
    supabase.from("wa_jobs").select("id, kind, status, payload, last_error, run_at").in("kind", ["automation", "campaign"]).order("run_at", { ascending: false }).limit(30),
    getAllProducts(),
  ]);
  const recent = (jobs ?? []) as { id: string; kind: string; status: string; payload: { automation?: string }; last_error: string | null; run_at: string }[];
  return (
    <>
      <PageHeader title="Automation Center" description="Cart, checkout and payment recovery, price-drop and back-in-stock alerts, follow-ups, retention and campaigns. Respects WhatsApp opt-in, STOP and the 24-hour rule; stops after purchase." />
      <AiSettingsForm initial={s} part="automations" />
      <div className="mt-6">
        <AutomationList items={(tpl ?? []) as AutomationTpl[]} products={products.map((p) => ({ id: p.id, name: p.name }))} />
      </div>
      <section className="mt-6 rounded-2xl border bg-white shadow-card">
        <h2 className="border-b px-4 py-3 font-heading font-semibold text-deep">Recent automation messages</h2>
        {recent.length === 0 ? <p className="p-4 text-sm text-muted-foreground">None yet.</p> : null}
        <ul className="divide-y text-sm">
          {recent.map((j) => (
            <li key={j.id} className="flex flex-wrap gap-3 px-4 py-2">
              <span className="font-medium">{j.payload.automation ?? j.kind}</span>
              <span className="text-xs">{j.status}{j.last_error ? ` · ${j.last_error}` : ""}</span>
              <span className="ml-auto text-xs text-muted-foreground">{timeAgo(j.run_at)}</span>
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
