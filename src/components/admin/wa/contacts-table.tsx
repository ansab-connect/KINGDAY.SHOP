import Link from "next/link";
import { Bot, Eye } from "lucide-react";
import { displayName, Empty, ModePill, ScoreBar, StagePill, timeAgo } from "@/components/admin/wa/shared";
import { STAGE_LABEL, STAGES } from "@/features/wa/settings";
import type { ContactRow } from "@/features/wa/queries";
import { formatPaise } from "@/lib/format";
import { StarButton } from "@/components/admin/wa/star-button";

/** Lead / chat list used by Inbox and CRM. Rows open the chat. */
export function ContactsTable({ rows, staff }: { rows: ContactRow[]; staff?: Map<string, string> }) {
  if (!rows.length) return <Empty>No customers here yet. Chats appear when customers message the AI number.</Empty>;
  return (
    <div className="overflow-x-auto rounded-2xl border bg-white shadow-card">
      <table className="w-full text-sm">
        <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground uppercase">
          <tr>
            <th className="px-4 py-2.5">Customer</th>
            <th className="px-3 py-2.5">Category</th>
            <th className="px-3 py-2.5">Score</th>
            <th className="hidden px-3 py-2.5 md:table-cell">Interested in</th>
            <th className="hidden px-3 py-2.5 sm:table-cell">Mode</th>
            <th className="hidden px-3 py-2.5 lg:table-cell">Assigned</th>
            <th className="px-3 py-2.5 text-right">Last contact</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((c) => {
            const interest = Object.values(c.interests ?? {}).sort((a, b) => b.at.localeCompare(a.at))[0];
            return (
              <tr key={c.id} className="hover:bg-muted/30">
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <StarButton contactId={c.id} starred={Boolean(c.starred)} />
                    <Link href={`/admin/ai-management/inbox/${c.id}`} prefetch={false} aria-label={`View chat with ${displayName(c)}`} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[#00a884] px-3 text-xs font-semibold text-white hover:bg-[#008f72]"><Eye className="size-3.5" /> View</Link>
                    <div className="min-w-0">
                      <Link href={`/admin/ai-management/inbox/${c.id}`} className="block font-medium text-deep hover:underline">{displayName(c)}</Link>
                      <p className="text-xs text-muted-foreground"><a href={`https://wa.me/${c.wa_id}`} target="_blank" rel="noreferrer" className="text-[#00a884] hover:underline">+{c.wa_id}</a>{c.location ? ` · ${c.location}` : ""}{c.visit_count > 1 ? ` · returning ×${c.visit_count}` : ""}{c.opted_in ? "" : " · STOP"}</p>
                    </div>
                  </div>
                </td>
                <td className="px-3 py-2.5"><StagePill stage={c.stage} />{c.intent === "needs_human" ? <p className="mt-0.5 text-[11px] font-semibold text-danger">wants a person</p> : null}</td>
                <td className="px-3 py-2.5"><ScoreBar score={c.score} /></td>
                <td className="hidden max-w-56 truncate px-3 py-2.5 text-xs md:table-cell">{interest ? `${interest.name ?? "Product"} · ${formatPaise(interest.price)}` : "-"}</td>
                <td className="hidden px-3 py-2.5 sm:table-cell"><ModePill mode={c.ai_mode} /></td>
                <td className="hidden px-3 py-2.5 text-xs lg:table-cell">{c.assigned_to ? staff?.get(c.assigned_to) ?? "Staff" : "-"}</td>
                <td className="px-3 py-2.5 text-right text-xs text-muted-foreground">{timeAgo(c.last_contact_at)}<br />{c.message_count} msgs</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** GET filter form (no client JS). */
export function ContactFilters({ action, q, stage, mode, extra, starred }: { action: string; q?: string; stage?: string; mode?: string; extra?: React.ReactNode; starred?: boolean }) {
  const cls = "h-10 rounded-lg border bg-white px-3 text-sm";
  return (
    <form role="search" action={action} className="mb-4 flex flex-wrap gap-2">
      <input name="q" defaultValue={q} placeholder="Name, phone or place" aria-label="Search" className={`${cls} min-w-48 flex-1`} />
      <select name="stage" defaultValue={stage ?? ""} aria-label="Lead category" className={cls}>
        <option value="">All categories</option>
        {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
      </select>
      <select name="mode" defaultValue={mode ?? ""} aria-label="Mode" className={cls}>
        <option value="">AI + manual</option>
        <option value="ai">AI</option>
        <option value="manual">Manual</option>
        <option value="paused">Paused</option>
      </select>
      {starred !== undefined ? (
        <label className={`${cls} inline-flex cursor-pointer items-center gap-1.5`}>
          <input type="checkbox" name="starred" value="1" defaultChecked={starred} /> ★ Starred only
        </label>
      ) : null}
      {extra}
      <button className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-royal px-4 text-sm font-semibold text-white"><Bot className="size-4" /> Filter</button>
    </form>
  );
}
