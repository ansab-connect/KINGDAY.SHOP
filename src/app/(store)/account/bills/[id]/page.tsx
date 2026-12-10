import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { PrintButton } from "@/components/admin/print-button";
import { Container } from "@/components/store/section";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyBill } from "@/features/account/my-bills";
import { requireUser } from "@/features/auth/session";
import { BILL_PAYMENT_METHODS } from "@/features/billing/bills";
import { getCompany } from "@/features/company";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDateTime, formatPaise } from "@/lib/format";

export const metadata: Metadata = { title: "Bill", robots: { index: false } };

async function BillContent({ params }: { params: PageProps<"/account/bills/[id]">["params"] }) {
  const { id } = await params;
  const me = await requireUser(`/account/bills/${id}`);
  const [b, company] = await Promise.all([getMyBill(me.id, id), getCompany()]);
  if (!b) notFound();
  const label = (v: string) => BILL_PAYMENT_METHODS.find((m) => m.value === v)?.label ?? v;
  const balance = b.grand_total - b.amount_paid;
  return (
    <Container className="py-6 sm:py-10 print:p-0">
      <style>{`@media print { header, footer, nav, .no-print { display: none !important } body { margin: 0 } }`}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[190mm] items-center justify-between gap-2">
        <Link href="/account/bills" className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold text-deep hover:bg-muted">
          <ArrowLeft aria-hidden className="size-4" /> My bills
        </Link>
        <PrintButton label="Download / Print" />
      </div>
      <article className="mx-auto max-w-[190mm] rounded-2xl border bg-white p-5 text-[13px] text-black sm:p-8 print:rounded-none print:border-0 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-black pb-4">
          <div>
            <Logo />
            <p className="mt-2 max-w-xs text-xs leading-snug text-neutral-700">
              {company.address}, Kozhikode, Kerala<br />Ph / WhatsApp: {company.whatsappDisplay}
            </p>
          </div>
          <div className="text-right">
            <p className="text-lg font-extrabold tracking-[0.15em]">KING DAY</p>
            <p className="mt-1 font-semibold">{b.bill_number}</p>
            <p className="text-xs text-neutral-700">{formatDateTime(new Date(b.created_at))}</p>
          </div>
        </div>
        <div className="mt-4">
          <p className="text-[10px] font-bold tracking-widest text-neutral-500 uppercase">Bill to</p>
          <p className="mt-1 text-base font-bold">{b.customer_name}</p>
          {b.customer_code ? <p className="font-semibold">Customer ID: {b.customer_code}</p> : null}
          {b.customer_phone ? <p>Ph: {b.customer_phone}</p> : null}
        </div>
        <table className="mt-5 w-full border-collapse text-left">
          <thead>
            <tr className="border-y-2 border-black text-xs uppercase">
              <th className="py-2 pr-2">#</th>
              <th className="py-2 pr-2">Item</th>
              <th className="py-2 pr-2 text-right">Qty</th>
              <th className="py-2 pr-2 text-right">Rate</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {b.items.map((i, n) => (
              <tr key={i.id} className="border-b border-neutral-300 align-top">
                <td className="py-2 pr-2">{n + 1}</td>
                <td className="py-2 pr-2">
                  {i.description}
                  {i.cycle_size ? <span className="block text-[11px] text-neutral-600">Size: {i.cycle_size}</span> : null}
                  {i.warranty ? <span className="block text-[11px] text-neutral-600">{i.warranty}</span> : null}
                </td>
                <td className="py-2 pr-2 text-right tabular-nums">{i.quantity}</td>
                <td className="py-2 pr-2 text-right tabular-nums">{formatPaise(i.unit_price)}</td>
                <td className="py-2 text-right tabular-nums">{formatPaise(i.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-4 ml-auto w-full max-w-xs text-sm">
          <Row label="Subtotal" value={formatPaise(b.subtotal)} />
          {b.discount ? <Row label="Discount" value={`- ${formatPaise(b.discount)}`} /> : null}
          <div className="mt-1 flex justify-between border-y-2 border-black py-2 text-lg font-extrabold">
            <span>Total</span>
            <span className="tabular-nums">{formatPaise(b.grand_total)}</span>
          </div>
          {b.payments.map((p) => (
            <Row key={p.position} label={`Paid · ${label(p.method)}`} value={formatPaise(p.amount)} />
          ))}
          {balance > 0 ? <Row label="Balance due" value={formatPaise(balance)} strong /> : <p className="py-1 font-semibold text-green-700">Paid in full</p>}
        </div>
        <p className="mt-10 text-xs text-neutral-600">Thank you for choosing KING DAY! 👑</p>
      </article>
    </Container>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between py-1 ${strong ? "font-bold" : ""}`}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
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
