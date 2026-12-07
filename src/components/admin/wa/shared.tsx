import Link from "next/link";
import { Pill } from "@/components/admin/status-badge";
import { STAGE_LABEL, type Stage } from "@/features/wa/settings";
import { cn } from "@/lib/utils";

/** Server-safe display helpers for AI Management pages. */

const STAGE_TONE: Record<Stage, "neutral" | "info" | "warning" | "danger" | "success" | "royal" | "gold"> = {
  new: "neutral",
  interested: "info",
  hot: "warning",
  ready: "danger",
  converted: "success",
  lost: "neutral",
  follow_up: "gold",
};

export function StagePill({ stage }: { stage: Stage }) {
  return <Pill tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</Pill>;
}

export function ModePill({ mode }: { mode: string }) {
  return <Pill tone={mode === "ai" ? "royal" : mode === "manual" ? "gold" : "neutral"}>{mode === "ai" ? "AI" : mode === "manual" ? "Manual" : "Paused"}</Pill>;
}

export function ScoreBar({ score }: { score: number }) {
  return (
    <span className="inline-flex items-center gap-2" title={`Lead score ${score}/100`}>
      <span className="h-1.5 w-14 overflow-hidden rounded-full bg-muted">
        <span className={cn("block h-full rounded-full", score >= 75 ? "bg-danger" : score >= 40 ? "bg-warning" : score >= 20 ? "bg-info" : "bg-muted-foreground/40")} style={{ width: `${score}%` }} />
      </span>
      <span className="text-xs tabular-nums text-muted-foreground">{score}</span>
    </span>
  );
}

export function Stat({ label, value, hint, href }: { label: string; value: string | number; hint?: string; href?: string }) {
  const body = (
    <div className="rounded-2xl border bg-white p-4 shadow-card">
      <p className="text-xs font-medium text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-2xl font-bold text-deep tabular-nums">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
  return href ? <Link href={href} className="block hover:opacity-90">{body}</Link> : body;
}

export function Pager({ page, total, size, base, params }: { page: number; total: number; size: number; base: string; params: Record<string, string | undefined> }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams(Object.entries({ ...params, page: String(p) }).filter(([, v]) => v) as [string, string][]);
    return `${base}?${sp}`;
  };
  return (
    <nav className="mt-4 flex items-center justify-between text-sm" aria-label="Pages">
      {page > 1 ? <Link className="rounded-lg border bg-white px-3 py-1.5 font-medium hover:bg-muted" href={href(page - 1)}>← Back</Link> : <span />}
      <span className="text-muted-foreground">Page {page} of {pages} · {total} total</span>
      {page < pages ? <Link className="rounded-lg border bg-white px-3 py-1.5 font-medium hover:bg-muted" href={href(page + 1)}>Next →</Link> : <span />}
    </nav>
  );
}

export function timeAgo(iso: string | null | undefined): string {
  if (!iso) return "-";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export const displayName = (c: { name: string | null; profile_name: string | null; wa_id: string }) => c.name || c.profile_name || `+${c.wa_id}`;

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-2xl border border-dashed bg-white p-8 text-center text-sm text-muted-foreground">{children}</p>;
}

/** ISO time n days ago (kept outside components: render must stay pure). */
export const daysAgoIso = (n: number) => new Date(Date.now() - n * 86400_000).toISOString();
/** Today's date in IST (YYYY-MM-DD). */
export const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
