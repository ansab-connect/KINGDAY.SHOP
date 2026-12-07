import type { Metadata } from "next";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { ConnectionCheck } from "@/components/admin/wa/settings-form";
import { siteConfig } from "@/config/site";

export const metadata: Metadata = { title: "API Settings" };

/** Shows only whether each secret is set — never the values. */
function Content() {
  const env = (k: string) => Boolean(process.env[k]);
  const base = siteConfig.url.replace(/\/$/, "");
  const rows: { key: string; label: string; required: boolean }[] = [
    { key: "WHATSAPP_TOKEN", label: "Permanent System User access token", required: true },
    { key: "WHATSAPP_PHONE_NUMBER_ID", label: "Phone Number ID of 9846858479", required: true },
    { key: "WHATSAPP_APP_SECRET", label: "Meta app secret (webhook signature check)", required: true },
    { key: "WHATSAPP_VERIFY_TOKEN", label: "Webhook verify token (any long random text)", required: true },
    { key: "GEMINI_API_KEY", label: "Google Gemini key (free tier) for AI replies & photos", required: true },
    { key: "CRON_SECRET", label: "Secret for the background worker", required: true },
    { key: "SUPABASE_SERVICE_ROLE_KEY", label: "Supabase service key (server only)", required: true },
    { key: "WHATSAPP_GRAPH_VERSION", label: "Graph API version (optional, default v23.0)", required: false },
    { key: "VOICE_TTS_URL", label: "Free self-hosted voice server (optional, voice is off)", required: false },
  ];
  return (
    <>
      <PageHeader title="API Settings" description="Secrets live in the hosting environment variables (Vercel / Cloudflare), never in the database or the browser." />
      <section className="rounded-2xl border bg-white p-4 shadow-card">
        <ul className="flex flex-col gap-2 text-sm">
          {rows.map((r) => (
            <li key={r.key} className="flex items-start gap-2">
              {env(r.key) ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> : <CircleAlert className={`mt-0.5 size-4 shrink-0 ${r.required ? "text-danger" : "text-muted-foreground"}`} />}
              <span><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{r.key}</code> {r.label} {env(r.key) ? <b className="text-success">set</b> : <b className={r.required ? "text-danger" : "text-muted-foreground"}>not set</b>}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="mt-4 grid gap-3 rounded-2xl border bg-white p-4 text-sm shadow-card">
        <h2 className="font-heading font-semibold text-deep">Meta webhook</h2>
        <p>Callback URL: <code className="rounded bg-muted px-1.5 py-0.5">{base}/api/whatsapp/webhook</code></p>
        <p>Verify token: the value of <code>WHATSAPP_VERIFY_TOKEN</code>. Subscribe the <b>messages</b> field.</p>
        <p>Background worker (every 10–15 min): <code className="rounded bg-muted px-1.5 py-0.5">{base}/api/whatsapp/cron</code> with header <code>Authorization: Bearer CRON_SECRET</code>.</p>
        <ConnectionCheck />
      </section>
    </>
  );
}

export default function Page() {
  return (
    <StaffOnly module="whatsapp" minimum="super_admin">
      <Content />
    </StaffOnly>
  );
}
