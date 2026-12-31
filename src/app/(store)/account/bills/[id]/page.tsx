import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { KingDayBillDoc } from "@/components/billing/king-day-bill-doc";
import { PrintButton } from "@/components/admin/print-button";
import { SharePdfButton } from "@/components/billing/share-pdf-button";
import { PaperSize } from "@/components/admin/paper-size";
import { Container } from "@/components/store/section";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyBill } from "@/features/account/my-bills";
import { requireUser } from "@/features/auth/session";
import { getBillingSettings } from "@/features/billing/settings";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Bill", robots: { index: false } };

// Cache Components needs at least one param to prerender the shell; real bill ids render on request.
export function generateStaticParams() {
  return [{ id: "00000000-0000-0000-0000-000000000000" }];
}

async function BillContent({ params }: { params: PageProps<"/account/bills/[id]">["params"] }) {
  const { id } = await params;
  const me = await requireUser(`/account/bills/${id}`);
  const [b, settings] = await Promise.all([getMyBill(me.id, id), getBillingSettings()]);
  if (!b) notFound();
  return (
    <Container className="py-6 sm:py-10 print:p-0">
      <style>{`@media print { header, footer, nav, .no-print { display: none !important } body { margin: 0 } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-2">
        <Link href="/account/bills" className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold text-deep hover:bg-muted">
          <ArrowLeft aria-hidden className="size-4" /> My bills
        </Link>
        <span className="flex flex-wrap items-center gap-3"><PaperSize name="bill" /><SharePdfButton fileName={b.bill_number} /><PrintButton label="Download / Print" /></span>
      </div>
      <KingDayBillDoc b={b} shop={settings.estimate} />
    </Container>
  );
}

export default function MyBillPage(props: PageProps<"/account/bills/[id]">) {
  if (!isSupabaseConfigured) notFound();
  return (
    <Suspense fallback={<Container className="py-12"><Skeleton className="h-96 w-full rounded-2xl" /></Container>}>
      <BillContent params={props.params} />
    </Suspense>
  );
}
