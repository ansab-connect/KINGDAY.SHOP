import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, ReceiptText } from "lucide-react";
import { AccountShell } from "@/components/store/account/account-shell";
import { ComingSoon } from "@/components/store/coming-soon";
import { Container } from "@/components/store/section";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyBills } from "@/features/account/my-bills";
import { requireUser } from "@/features/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDateTime, formatPaise } from "@/lib/format";

export const metadata: Metadata = { title: "My Bills", robots: { index: false } };

async function BillsContent() {
  const me = await requireUser("/account/bills");
  const bills = await getMyBills(me.id);
  const due = bills.reduce((s, b) => s + Math.max(b.grand_total - b.amount_paid, 0), 0);
  return (
    <AccountShell active="/account/bills" title="My bills">
      <p className="-mt-2 mb-5 text-sm text-muted-foreground">Bills from the KING DAY shop counter.</p>
      {due > 0 ? (
        <p className="mb-5 rounded-xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900">Balance due: {formatPaise(due)}</p>
      ) : null}
      {bills.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed px-6 py-14 text-center">
          <ReceiptText aria-hidden className="size-10 text-royal-300" />
          <p className="mt-4 font-heading text-lg font-semibold text-deep">No bills yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Bills made at our shop for your mobile number will appear here.</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {bills.map((b) => {
            const bal = b.grand_total - b.amount_paid;
            return (
              <li key={b.id}>
                <Link href={`/account/bills/${b.id}`} className="flex items-center justify-between gap-3 rounded-2xl border p-4 hover:shadow-card sm:p-5">
                  <div className="min-w-0">
                    <p className="font-heading font-semibold text-deep">KING DAY · {b.bill_number}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(new Date(b.created_at))}</p>
                  </div>
                  <div className="flex items-center gap-2 text-right">
                    <div>
                      <p className="font-bold text-deep tabular">{formatPaise(b.grand_total)}</p>
                      <p className={bal > 0 ? "text-xs font-semibold text-amber-700" : "text-xs text-green-700"}>{bal > 0 ? `Balance ${formatPaise(bal)}` : "Paid"}</p>
                    </div>
                    <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </AccountShell>
  );
}

export default function MyBillsPage() {
  if (!isSupabaseConfigured) return <ComingSoon icon={ReceiptText} title="My bills" body="Your shop bills will appear here." />;
  return (
    <Suspense fallback={<Container className="py-12"><Skeleton className="h-72 w-full rounded-2xl" /></Container>}>
      <BillsContent />
    </Suspense>
  );
}
