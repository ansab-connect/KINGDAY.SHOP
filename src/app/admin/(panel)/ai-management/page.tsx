import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { displayName, StagePill, Stat, timeAgo } from "@/components/admin/wa/shared";
import { getAiSettings, messageStats, stageCounts, usageSince } from "@/features/wa/queries";
import { createClient } from "@/lib/supabase/server";
import { isGeminiConfigured } from "@/lib/gemini";
import { isWhatsAppConfigured } from "@/lib/whatsapp-cloud";
import type { Stage } from "@/features/wa/settings";

export const metadata: Metadata = { title: "AI Overview" };
const B = "/admin/ai-management";

async function Content() {
  const supabase = await createClient();
  const [counts, s, stats, usage, attention] = await Promise.all([
    stageCounts(),
    getAiSettings(),
    messageStats(7),
    usageSince(1),
    supabase.from("wa_contacts").select("id, wa_id, name, profile_name, stage, last_contact_at, intent").or("intent.eq.needs_human,stage.eq.ready,ai_mode.eq.manual").order("last_contact_at", { ascending: false }).limit(8),
  ]);
  const calls = usage.reduce((a, r) => a + r.calls, 0);
  const setup = [
    { ok: isWhatsAppConfigured() && Boolean(process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_VERIFY_TOKEN), text: "WhatsApp Cloud API credentials set", href: `${B}/api` },
    { ok: isGeminiConfigured(), text: "Free AI key (Gemini) set", href: `${B}/api` },
    { ok: s.agent.enabled, text: "AI replies switched on", href: `${B}/agent` },
    { ok: Boolean(s.business.delivery || s.business.warranty), text: "Store info (delivery / warranty / EMI) filled", href: `${B}/agent` },
    { ok: s.main_number.enabled && Boolean(s.main_number.number), text: "Main number lead reports on", href: `${B}/notifications` },
    { ok: s.automations.enabled, text: "Automations on (optional)", href: `${B}/automations` },
  ];
  const rows = (attention.data ?? []) as { id: string; wa_id: string; name: string | null; profile_name: string | null; stage: Stage; last_contact_at: string; intent: string | null }[];

  return (
    <>
      <PageHeader title="AI Overview" description="KING DAY AI WhatsApp sales system: leads, chats and AI health at a glance." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="All leads" value={counts.all} href={`${B}/crm`} />
        <Stat label="Hot leads" value={counts.hot} href={`${B}/crm?stage=hot`} />
        <Stat label="Ready to buy" value={counts.ready} href={`${B}/crm?stage=ready`} />
        <Stat label="Converted" value={counts.converted} href={`${B}/crm?stage=converted`} />
        <Stat label="Messages in (7 days)" value={stats.inbound} />
        <Stat label="AI replies (7 days)" value={stats.ai} />
        <Stat label="Need a person" value={counts.attention} href={`${B}/crm?segment=attention`} />
        <Stat label="AI calls today" value={`${calls} / ${s.agent.daily_ai_limit}`} href={`${B}/usage`} />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-white p-4 shadow-card">
          <h2 className="font-heading font-semibold text-deep">Setup checklist</h2>
          <ul className="mt-3 flex flex-col gap-2 text-sm">
            {setup.map((x) => (
              <li key={x.text}>
                <Link href={x.href} className="flex items-center gap-2 hover:underline">
                  {x.ok ? <CheckCircle2 className="size-4 text-success" /> : <CircleAlert className="size-4 text-warning" />}
                  {x.text}
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border bg-white p-4 shadow-card">
          <h2 className="font-heading font-semibold text-deep">Needs attention</h2>
          {rows.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Nothing waiting.</p> : null}
          <ul className="mt-3 divide-y text-sm">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`${B}/inbox/${r.id}`} className="flex items-center gap-2 py-2 hover:bg-muted/40">
                  <span className="flex-1 font-medium text-deep">{displayName(r)}</span>
                  {r.intent === "needs_human" ? <span className="text-xs font-semibold text-danger">wants a person</span> : null}
                  <StagePill stage={r.stage} />
                  <span className="text-xs text-muted-foreground">{timeAgo(r.last_contact_at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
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
