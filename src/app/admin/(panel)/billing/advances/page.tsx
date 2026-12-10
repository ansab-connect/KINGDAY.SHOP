import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, HandCoins } from "lucide-react";
import { CancelAdvance } from "@/components/admin/billing/cancel-advance";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { Button } from "@/components/ui/button";
import { listAdvances } from "@/features/billing/advances";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDateTime, formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Advances" };

const TABS = [
  { value: "open", label: "Waiting for bill" },
  { value: "used", label: "Billed" },
  { value: "cancelled", label: "Cancelled" },
] as const;

async function AdvancesContent({ searchParams }: { searchParams: PageProps<"/admin/billing/advances">["searchParams"] }) {
  const sp = await searchParams;
  const status = sp.status === "used" || sp.status === "cancelled" ? sp.status : "open";
  const rows = isSupabaseConfigured ? await listAdvances(status) : [];
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return (
    <>
      <Link href="/admin/billing" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-royal">
        <ArrowLeft aria-hidden className="size-4" /> All bills
      </Link>
      <PageHeader
        title="Advances"
        description="Money taken for a future sale. Make the sale bill for each one, and the advance comes off that bill automatically."
        actions={
          <Button asChild>
            <Link href="/admin/billing/new?type=advance"><HandCoins aria-hidden /> New advance</Link>
          </Button>
        }
      />
      {typeof sp.new === "string" ? <p className="mb-4 rounded-lg bg-green-100 px-3 py-2 text-sm font-medium text-green-800">Advance {sp.new} saved.</p> : null}
      <nav aria-label="Advance status" className="mb-4 flex flex-wrap gap-1.5">
        {TABS.map((t) => (
          <Link key={t.value} href={t.value === "open" ? "/admin/billing/advances" : `/admin/billing/advances?status=${t.value}`} aria-current={status === t.value ? "page" : undefined}
            className={cn("rounded-full border px-3 py-1.5 text-sm font-medium", status === t.value ? "border-royal bg-royal text-white" : "bg-card text-muted-foreground hover:text-royal")}>
            {t.label}
          </Link>
        ))}
      </nav>
      <p className="mb-3 text-sm text-muted-foreground">{rows.length} advance{rows.length === 1 ? "" : "s"} · {formatPaise(total)}</p>
      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-muted-foreground">Nothing here.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((a) => (
            <li key={a.id} className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border bg-card p-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-deep">{a.customer_name} <span className="text-xs font-normal text-muted-foreground">{a.customer_code} · {a.customer_phone}</span></p>
                {a.note ? <p className="mt-0.5 text-sm text-deep">{a.note}</p> : null}
                <p className="mt-0.5 text-xs text-muted-foreground">{a.advance_number} · {formatDateTime(new Date(a.created_at))}{a.cancel_reason ? ` · ${a.cancel_reason}` : ""}</p>
              </div>
              <div className="flex flex-col items-end gap-1.5">
                <p className="font-heading text-lg font-bold text-deep tabular">{formatPaise(a.amount)}</p>
                {a.status === "open" ? (
                  <>
                    <Link href={`/admin/billing/new?type=sale&customer=${a.customer_id}`} className="inline-flex h-8 items-center rounded-lg bg-royal px-3 text-xs font-semibold text-white hover:bg-royal-800">Make sale bill</Link>
                    <CancelAdvance id={a.id} />
                  </>
                ) : a.status === "used" && a.bill_id ? (
                  <Link href={`/admin/billing/${a.bill_id}`} className="text-xs font-medium text-royal hover:underline">Bill {a.bill?.bill_number}</Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function AdvancesPage(props: PageProps<"/admin/billing/advances">) {
  return (
    <StaffOnly module="orders">
      <AdvancesContent searchParams={props.searchParams} />
    </StaffOnly>
  );
}
