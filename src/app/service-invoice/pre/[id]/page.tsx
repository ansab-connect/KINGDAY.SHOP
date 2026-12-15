import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { PaperSize } from "@/components/admin/paper-size";
import { BestFitHeader } from "@/components/service/best-fit-header";
import { InvoiceShare } from "@/components/service/invoice-share";
import { getBillingSettings } from "@/features/billing/settings";
import { Skeleton } from "@/components/ui/skeleton";
import { siteConfig } from "@/config/site";
import { getCurrentUser } from "@/features/auth/session";
import { createClient } from "@/lib/supabase/server";
import { BEST_FIT_PAY_QR, upiPayLink } from "@/features/service/pay-qr";

export const metadata: Metadata = { title: "Inspection pre-invoice", robots: { index: false, follow: false } };

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });
const rs = (p: number) => inr.format(p / 100);

type PI = { id: string; trip_ways?: number; invoice_number: string; booking_id: string; customer_name: string; customer_mobile: string; customer_address: string | null; service_type_label: string | null; service_mode: string; distance_km: number; slab_code: string; slab_min_km: number; slab_max_km: number | null; rate_paise: number; charge_paise: number; tax_percent: number; tax_paise: number; total_paise: number; amount_paid: number; balance: number; payment_status: string; status: string; company: Record<string, string>; created_at: string };

/** Printable inspection PRE-INVOICE (customer, service team and accounts; RLS decides). */
async function PreInvoice({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  if (!(await getCurrentUser())) redirect(`/login?next=/service-invoice/pre/${id}`);
  const supabase = await createClient();
  const { data } = await supabase.from("inspection_pre_invoices").select("*").eq("id", id).maybeSingle();
  const p = data as PI | null;
  if (!p) notFound();
  const { data: b } = await supabase.from("service_bookings").select("booking_code").eq("id", p.booking_id).maybeSingle();
  const code = (b as { booking_code?: string } | null)?.booking_code ?? "";
  const { bestFit } = await getBillingSettings();
  const link = `${siteConfig.url}/service-invoice/pre/${p.id}`;
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap items-center gap-3 print:hidden"><PaperSize name="service" /><InvoiceShare whatsappText={`BEST FIT inspection pre-invoice ${p.invoice_number}\nBooking ${code}\nTotal ${rs(p.total_paise)}\nView: ${link}`} phone={p.customer_mobile} /></div>
      {p.status === "void" ? <p className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-sm font-semibold text-danger">VOID — this pre-invoice was cancelled.</p> : null}
      <article data-paper className="rounded-2xl border bg-white p-6 shadow-card sm:p-10 print:rounded-none print:border-0 print:shadow-none">
        <header className="flex flex-col gap-6 border-b pb-6 sm:flex-row sm:items-start sm:justify-between">
          <BestFitHeader legal={bestFit} />
          <div className="sm:text-right">
            <p className="inline-block rounded bg-[#4B0082] px-3 py-1 text-xs font-bold tracking-[0.2em] text-white">PRE-INVOICE</p>
            <p className="mt-2 font-mono text-xl font-bold text-deep">{p.invoice_number}</p>
            <p className="text-sm text-muted-foreground">Date: {new Date(p.created_at).toLocaleDateString("en-IN")}</p>
            <p className="text-sm text-muted-foreground">Service Booking ID: {code}</p>
          </div>
        </header>
        <section className="grid gap-6 border-b py-6 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase">Customer</p>
            <p className="mt-1 font-semibold text-deep">{p.customer_name}</p>
            <p className="text-sm text-deep">{p.customer_mobile}</p>
            <p className="text-sm whitespace-pre-line text-deep">{p.customer_address}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase">Service</p>
            <p className="mt-1 text-sm text-deep">{p.service_type_label} · {p.service_mode === "centre" ? "Service centre" : "Home service"}</p>
          </div>
        </section>
        <table className="mt-6 w-full text-sm">
          <thead><tr className="border-b text-left text-xs text-muted-foreground uppercase"><th className="py-2">Description</th><th className="py-2 text-right">Amount</th></tr></thead>
          <tbody className="tabular-nums">
            <tr className="border-b"><td className="py-2.5">Inspection charge — verified road distance {p.distance_km} km{p.trip_ways === 2 ? " × 2 (two-way)" : " (one-way)"} × {rs(p.rate_paise)}/km<span className="block text-xs text-muted-foreground">Slab {p.slab_code}: {p.slab_min_km}–{p.slab_max_km ?? "above"} km</span></td><td className="py-2.5 text-right">{rs(p.charge_paise)}</td></tr>
            {p.tax_paise ? <tr className="border-b"><td className="py-2.5">Tax ({p.tax_percent}%)</td><td className="py-2.5 text-right">{rs(p.tax_paise)}</td></tr> : null}
          </tbody>
        </table>
        <dl className="mt-4 ml-auto flex w-full max-w-xs flex-col gap-1.5 text-sm tabular-nums">
          <div className="flex justify-between border-t pt-2 text-base font-bold text-deep"><dt>Total</dt><dd>{rs(p.total_paise)}</dd></div>
          {p.amount_paid ? <div className="flex justify-between"><dt className="text-muted-foreground">Paid</dt><dd>− {rs(p.amount_paid)}</dd></div> : null}
          <div className="flex justify-between font-semibold"><dt>Balance</dt><dd>{rs(p.balance)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Payment status</dt><dd className="font-semibold capitalize">{p.payment_status}</dd></div>
        </dl>
        {p.balance > 0 && p.status === "issued" ? (
          <section className="mt-6 flex flex-col items-center gap-2 rounded-2xl border-2 border-royal/30 bg-royal-50/50 p-5 text-center">
            <a href={upiPayLink(p.balance, `BEST FIT ${p.invoice_number}`)} className="inline-flex h-12 items-center justify-center rounded-full bg-gold px-8 text-base font-bold text-deep hover:bg-gold-300">Pay {rs(p.balance)} now (UPI)</a>
            <p className="text-xs text-muted-foreground">Opens GPay / PhonePe / Paytm on your phone. On a computer, scan the QR below.</p>
            {BEST_FIT_PAY_QR ? (
              // eslint-disable-next-line @next/next/no-img-element -- static shop QR
              <img src={BEST_FIT_PAY_QR} alt="Payment QR code" className="w-56 rounded-xl border bg-white" />
            ) : null}
            <p className="text-xs text-muted-foreground">Scan with any UPI app (GPay, PhonePe, Paytm). Send the payment screenshot on WhatsApp with invoice {p.invoice_number}.</p>
          </section>
        ) : null}
        <footer className="mt-8 flex flex-col gap-2 border-t pt-4 text-xs text-muted-foreground">
          {p.company?.payment_instructions ? <p className="whitespace-pre-line text-deep">{p.company.payment_instructions}</p> : null}
          {p.company?.terms ? <p className="whitespace-pre-line">{p.company.terms}</p> : null}
          <p>This is a pre-invoice for the inspection visit. Service and parts are billed on the final invoice; this amount is not charged again.</p>
        </footer>
      </article>
    </div>
  );
}

export default function PreInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <main className="min-h-screen bg-canvas print:bg-white">
      <Suspense fallback={<div className="mx-auto max-w-3xl p-8"><Skeleton className="h-[30rem] rounded-2xl" /></div>}>
        <PreInvoice params={params} />
      </Suspense>
    </main>
  );
}
