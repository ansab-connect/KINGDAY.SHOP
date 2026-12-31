import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, Pencil, Plus } from "lucide-react";
import { KingDayBillDoc } from "@/components/billing/king-day-bill-doc";
import { CancelBill, DeleteBill, ShareBill } from "@/components/admin/billing/bill-actions";
import { SharePdfButton } from "@/components/billing/share-pdf-button";
import { PaperSize } from "@/components/admin/paper-size";
import { PrintButton } from "@/components/admin/print-button";
import { can, getCurrentUser, hasRole } from "@/features/auth/session";
import { getBill } from "@/features/billing/bills";
import { getBillingSettings } from "@/features/billing/settings";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDateTime, formatPaise } from "@/lib/format";

export const metadata: Metadata = { title: "Bill", robots: { index: false } };

/** Printable A4 / receipt bill. Print, or "Save as PDF" to download. */
async function BillView({ params, searchParams }: { params: PageProps<"/admin/billing/[id]">["params"]; searchParams: PageProps<"/admin/billing/[id]">["searchParams"] }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isSupabaseConfigured) notFound();
  const me = await getCurrentUser();
  if (!me || !hasRole(me, "staff")) notFound();
  const [b, settings] = await Promise.all([getBill(id), getBillingSettings()]);
  const shop = settings.estimate;
  if (!b) notFound();
  const cancelled = b.status === "cancelled";
  const mayCancel =
    !cancelled &&
    (b.kind === "sale" ? can(me, "orders", "edit") || can(me, "orders", "delete") : can(me, "billing", "edit") || can(me, "billing", "delete") || can(me, "service", "edit"));
  const balance = b.grand_total - b.amount_paid;
    const waText = [
    `KING DAY ${b.kind === "sale" ? "Bill" : "Service bill"} ${b.bill_number}`,
    b.customer_code ? `Customer ID: ${b.customer_code}` : "",
    `Date: ${formatDateTime(new Date(b.created_at))}`,
    ...b.items.map((i) => `${i.quantity} × ${i.description} = ${formatPaise(i.line_total)}`),
    b.discount ? `Discount: -${formatPaise(b.discount)}` : "",
    `Total: ${formatPaise(b.grand_total)}`,
    balance > 0 ? `Paid ${formatPaise(b.amount_paid)} · Balance ${formatPaise(balance)}` : "Paid in full. Thank you!",
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <main className="min-h-dvh bg-neutral-200 py-6 print:bg-white print:py-0">
      <style>{`@media print { body { margin: 0 } .no-print { display: none !important } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[190mm] flex-wrap items-center justify-between gap-2 px-4">
        <Link href="/admin/billing" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-400 bg-white px-3 text-sm font-semibold text-neutral-800 hover:bg-neutral-50">
          <ArrowLeft aria-hidden className="size-4" /> All bills
        </Link>
        <span className="flex flex-wrap gap-2">
          <Link href={`/admin/billing/new?type=${b.kind}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-400 bg-white px-3 text-sm font-semibold text-neutral-800 hover:bg-neutral-50">
            <Plus aria-hidden className="size-4" /> New bill
          </Link>
          <ShareBill phone={b.customer_phone} text={waText} />
          <PaperSize name="bill" />
          <SharePdfButton fileName={b.bill_number} /><PrintButton label="Print / PDF" />
          {mayCancel ? (
            <Link href={`/admin/billing/new?edit=${b.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-neutral-400 bg-white px-3 text-sm font-semibold text-neutral-800 hover:bg-neutral-50">
              <Pencil aria-hidden className="size-4" /> Edit
            </Link>
          ) : null}
          {mayCancel ? <CancelBill id={b.id} /> : null}
          {mayCancel || cancelled ? <DeleteBill id={b.id} number={b.bill_number} /> : null}
        </span>
        {sp.new === "1" ? <p className="w-full rounded-lg bg-green-100 px-3 py-2 text-sm font-medium text-green-800">Bill {b.bill_number} saved.</p> : null}
      </div>

      <KingDayBillDoc b={b} shop={shop} />
    </main>
  );
}

export default function BillPage(props: PageProps<"/admin/billing/[id]">) {
  return (
    <Suspense fallback={null}>
      <BillView params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
