import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { SharePdfButton } from "@/components/billing/share-pdf-button";
import { PaperSize } from "@/components/admin/paper-size";
import { PrintButton } from "@/components/admin/print-button";
import { Skeleton } from "@/components/ui/skeleton";
import { getCurrentUser, hasRole } from "@/features/auth/session";
import { getOrderDetail } from "@/features/orders/queries";
import { gstLines, isIntra, placeOfSupply, type GstDetails } from "@/features/orders/gst";
import { getBillingSettings } from "@/features/billing/settings";
import { formatDate, formatPaise } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Bill", robots: { index: false, follow: false } };

type Company = { name?: string; division?: string; gstin?: string; phone?: string; email?: string; address?: string; terms?: string };
type Addr = { full_name?: string | null; phone?: string | null; line1?: string | null; line2?: string | null; landmark?: string | null; city?: string | null; state?: string | null; postal_code?: string | null };

const addrLines = (a: Addr) => [a.line1, a.line2, a.landmark ? `Near ${a.landmark}` : null, [a.city, a.state].filter(Boolean).join(", ") + (a.postal_code ? ` – ${a.postal_code}` : "")].filter((x) => x && x.trim());

/** Indian-style amount in words (rupees and paise). */
function inWords(paise: number) {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (n: number) => (n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ""}`);
  const three = (n: number) => (n >= 100 ? `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${two(n % 100)}` : ""}` : two(n));
  const words = (n: number): string => {
    if (n === 0) return "Zero";
    const parts: string[] = [];
    const crore = Math.floor(n / 1e7), lakh = Math.floor((n % 1e7) / 1e5), thousand = Math.floor((n % 1e5) / 1e3), rest = n % 1e3;
    if (crore) parts.push(`${words(crore)} Crore`);
    if (lakh) parts.push(`${two(lakh)} Lakh`);
    if (thousand) parts.push(`${two(thousand)} Thousand`);
    if (rest) parts.push(three(rest));
    return parts.join(" ");
  };
  const r = Math.floor(paise / 100), p = paise % 100;
  return `Rupees ${words(r)}${p ? ` and ${two(p)} Paise` : ""} Only`;
}

/**
 * Standard A4 tax invoice for a product order (customer: own orders; staff: all — RLS decides).
 * Billing = the account holder (name, phone, email, customer ID; never the delivery address);
 * Shipping = the delivery address typed at checkout. Each line shows the warranty and cycle
 * size saved when the order was placed. "Print / Save as PDF" prints on A4.
 */
async function Invoice({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const wantGst = (await searchParams).gst === "1";
  const me = await getCurrentUser();
  if (!me) redirect(`/login?next=/order-invoice/${id}`);
  const o = await getOrderDetail(id, { staff: hasRole(me, "staff") });
  if (!o) notFound();
  // Customers always get the KING DAY Estimation Bill (no company name, GSTIN or GST breakdown).
  // Staff can still open an EARLIER GST bill of an order here (?gst=1); new GST tax invoices
  // (MBT KD numbers) print from Admin → order → GST tax invoice.
  const gst = wantGst && hasRole(me, "staff") && (o.gst_invoice === true || Boolean((o as unknown as { gst_details?: unknown }).gst_details));
  const supabase = await createClient();
  const { data: ord } = await supabase.from("orders").select("user_id").eq("id", id).maybeSingle();
  const uid = (ord as { user_id: string | null } | null)?.user_id ?? null;
  const [{ data: prof }, { data: comp }, billSnap, billing] = await Promise.all([
    uid ? supabase.from("profiles").select("full_name, phone, customer_code").eq("id", uid).maybeSingle() : Promise.resolve({ data: null }),
    // Earlier GST bills print the company details; the setting itself is staff-only.
    createAdminClient().from("store_settings").select("value").eq("key", "best_fit.company").maybeSingle(),
    // The billing address saved on the order when it was placed (never the delivery address).
    supabase.from("orders").select("billing_address").eq("id", id).maybeSingle(),
    getBillingSettings(),
  ]);
  const billAddr = ((billSnap.data as { billing_address?: Addr & { name?: string; gstin?: string } } | null)?.billing_address ?? null);
  const est = billing.estimate;
  const profile = prof as { full_name: string | null; phone: string | null; customer_code: string | null } | null;
  // Billing = the account holder (name, phone, email from their account). It never copies
  // the delivery address: that belongs to the recipient and shows only under Shipping.
  const company = ((comp as { value: Company } | null)?.value ?? {}) as Company;
  const ship = o.shipping_address as Addr;
  const shipment = [...o.shipments].sort((x, y) => y.created_at.localeCompare(x.created_at))[0];
  const billName = billAddr?.name || profile?.full_name || o.customer_name;
  const billPhone = billAddr?.phone || profile?.phone || o.customer_phone;
  const gd = gst ? ((o as unknown as { gst_details?: GstDetails | null }).gst_details ?? null) : null;
  const invoiceNo = gst ? gd?.invoice_no || o.order_number : o.order_number;
  const intra = isIntra(gd, ship.state);
  const lines = gst ? gstLines(o, gd, intra) : [];
  const sum = (k: "taxable" | "cgst" | "sgst" | "igst" | "total") => lines.reduce((n, l) => n + l[k], 0);
  const seller = gst ? company.name || "Motherbits Technologies LLP" : est.name;
  // COD advance: paid online before the order is confirmed (status leaves "pending"); the rest is cash at delivery.
  const advance = o.payment_method === "cod" ? Math.min(o.cod_advance ?? 0, o.grand_total) : 0;
  const advancePaid = advance > 0 && o.status !== "pending" && o.status !== "cancelled";
  const paymentText = o.payment_method !== "cod"
    ? `Online · ${o.payment_status === "paid" ? "Paid" : o.payment_status}`
    : advance > 0
      ? o.payment_status === "paid" ? "Cash on delivery · Paid" : `Cash on delivery · ${formatPaise(advance)} advance ${advancePaid ? "paid" : "not paid yet"} · ${formatPaise(o.grand_total - advance)} at delivery`
      : `Cash on delivery · ${o.payment_status === "paid" ? "Paid" : "pay at delivery"}`;
  const advanceRows = advance > 0 ? (
    <>
      <tr><td className="py-0.5 text-neutral-600">{advancePaid ? "Advance paid online" : "Advance (not paid yet)"}</td><td className="text-right">− {formatPaise(advance)}</td></tr>
      <tr className="text-[13px] font-bold"><td className="py-0.5">{o.payment_status === "paid" ? "Balance paid at delivery" : "Balance to pay on delivery"}</td><td className="text-right">{formatPaise(o.grand_total - advance)}</td></tr>
    </>
  ) : null;
  const lineDiscount = (i: { unit_price: number; quantity: number; line_total: number }) => Math.max(0, i.unit_price * i.quantity - i.line_total);

  return (
    <div className="mx-auto max-w-[210mm] px-4 py-8 print:max-w-none print:p-0">
      {/* A4 page, 12 mm margins (no thermal / small receipt layout). */}
      <div className="mb-4 flex flex-wrap items-center justify-end gap-3 print:hidden"><PaperSize name="estimate" /><SharePdfButton fileName={invoiceNo} /><PrintButton /></div>
      <article data-paper className="min-h-[297mm] bg-white p-[12mm] text-[12px] leading-snug text-[#1A0F2E] shadow-card print:min-h-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-2 border-[#4B0082] pb-4">
          <div className="max-w-[60%]">
            {/* eslint-disable-next-line @next/next/no-img-element -- official logo file, printed */}
            <img src="/brand/kingday-horizontal-color.svg" alt="KING DAY" className={gst ? "h-6 w-auto" : "h-11 w-auto"} />
            {gst ? <p className="mt-2 text-base font-bold">{seller}</p> : null}
            {gst ? (
              <>
                <p className="text-[11px] text-neutral-600">{company.address}</p>
                <p className="text-[11px] text-neutral-600">Phone: {company.phone} · {company.email}</p>
                {company.gstin ? <p className="text-[11px] font-semibold">GSTIN: {company.gstin}</p> : null}
              </>
            ) : (
              <>
                <p className="mt-2 text-base font-bold">{est.name}</p>
                <p className="text-[11px] text-neutral-600">{est.address}</p>
                <p className="text-[11px] text-neutral-600">Phone: {est.phone}</p>
              </>
            )}
          </div>
          <div className="text-right">
            <p className="text-xl font-bold tracking-wide text-[#4B0082] uppercase">{gst ? "Tax Invoice" : "Bill"}</p>
            <table className="mt-2 ml-auto text-[11px]">
              <tbody>
                <tr><td className="pr-3 text-neutral-600">{gst ? "Invoice no." : "Bill no."}</td><td className="font-mono font-semibold">{invoiceNo}</td></tr>
                <tr><td className="pr-3 text-neutral-600">{gst ? "Invoice date" : "Date"}</td><td>{formatDate(new Date(gst && gd?.invoice_date ? gd.invoice_date : o.placed_at))}</td></tr>
                {gst ? <tr><td className="pr-3 text-neutral-600">Place of supply</td><td>{placeOfSupply(ship.state)}</td></tr> : null}
                <tr><td className="pr-3 text-neutral-600">Order no.</td><td className="font-mono">{o.order_number}</td></tr>
                <tr><td className="pr-3 text-neutral-600">Payment</td><td>{paymentText}</td></tr>
                {profile?.customer_code ? <tr><td className="pr-3 text-neutral-600">Customer ID</td><td className="font-mono">{profile.customer_code}</td></tr> : null}
              </tbody>
            </table>
          </div>
        </header>

        <section className="grid grid-cols-[3fr_2fr] border-b">
          <div className="border-r py-3 pr-4">
            <p className="text-[10px] font-bold tracking-wider text-[#4B0082] uppercase">Shipping address (deliver here)</p>
            <p className="mt-1 text-[14px] font-bold">{ship.full_name || o.customer_name}</p>
            {addrLines(ship).map((l) => <p key={l} className="text-[13px]">{l}</p>)}
            <p className="text-[13px] font-semibold">Phone: {ship.phone || o.customer_phone}</p>
            {shipment?.carrier || shipment?.tracking_number ? (
              <div className="mt-2 inline-block border-[3px] border-black px-3 py-1.5 text-center">
                <p className="text-[9px] font-bold tracking-widest uppercase">Delivery partner</p>
                <p className="text-lg leading-tight font-black uppercase">{shipment.carrier || "Courier"}</p>
                {shipment.tracking_number ? <p className="font-mono text-[11px] font-bold">AWB / Tracking: {shipment.tracking_number}</p> : null}
              </div>
            ) : null}
          </div>
          <div className="py-3 pl-4 text-[11px]">
            <p className="text-[10px] font-bold tracking-wider text-[#4B0082] uppercase">Billing address</p>
            <p className="mt-1 font-semibold">{billName}</p>
            {profile?.customer_code ? <p>Customer ID: {profile.customer_code}</p> : null}
            <p>Phone: {billPhone}</p>
            {billAddr ? addrLines(billAddr).map((l) => <p key={l}>{l}</p>) : null}
            {o.customer_email ? <p>{o.customer_email}</p> : null}
            {gst && gd?.buyer_gstin ? <p className="font-semibold">GSTIN: {gd.buyer_gstin}</p> : null}
          </div>
        </section>

        {gst ? (
          <table className="mt-4 w-full border-collapse text-[10.5px]">
            <thead>
              <tr className="bg-[#4B0082] text-left text-white">
                <th className="px-1.5 py-1.5">#</th><th className="px-1.5 py-1.5">Description</th><th className="px-1.5 py-1.5">HSN/SAC</th>
                <th className="px-1.5 py-1.5 text-right">Qty</th><th className="px-1.5 py-1.5 text-right">Taxable</th><th className="px-1.5 py-1.5 text-right">GST</th>
                {intra ? <><th className="px-1.5 py-1.5 text-right">CGST</th><th className="px-1.5 py-1.5 text-right">SGST</th></> : <th className="px-1.5 py-1.5 text-right">IGST</th>}
                <th className="px-1.5 py-1.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {lines.map((l, n) => (
                <tr key={l.key} className="border-b align-top">
                  <td className="px-1.5 py-2">{n + 1}</td><td className="px-1.5 py-2 font-semibold">{l.name}</td><td className="px-1.5 py-2">{l.hsn || "—"}</td>
                  <td className="px-1.5 py-2 text-right">{l.qty}</td><td className="px-1.5 py-2 text-right">{formatPaise(l.taxable)}</td><td className="px-1.5 py-2 text-right">{l.rate}%</td>
                  {intra ? <><td className="px-1.5 py-2 text-right">{formatPaise(l.cgst)}</td><td className="px-1.5 py-2 text-right">{formatPaise(l.sgst)}</td></> : <td className="px-1.5 py-2 text-right">{formatPaise(l.igst)}</td>}
                  <td className="px-1.5 py-2 text-right">{formatPaise(l.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
        <table className="mt-4 w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#4B0082] text-left text-white">
              <th className="w-8 px-2 py-1.5 font-semibold">#</th>
              <th className="px-2 py-1.5 font-semibold">Description</th>
              <th className="w-12 px-2 py-1.5 text-right font-semibold">Qty</th>
              <th className="w-24 px-2 py-1.5 text-right font-semibold">Rate</th>
              <th className="w-20 px-2 py-1.5 text-right font-semibold">Discount</th>
              <th className="w-24 px-2 py-1.5 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {o.order_items.map((i, n) => (
              <tr key={i.id} className="border-b align-top">
                <td className="px-2 py-2">{n + 1}</td>
                <td className="px-2 py-2">
                  <p className="font-semibold">{i.product_name}{i.variant_name ? ` – ${i.variant_name}` : ""}</p>
                  <p className="text-[10px] text-neutral-600">SKU: {i.sku}{i.cycle_size ? ` · Size: ${i.cycle_size}` : ""}</p>
                  {i.warranty ? <p className="text-[10px] text-neutral-600">{i.warranty}</p> : null}
                </td>
                <td className="px-2 py-2 text-right">{i.quantity}</td>
                <td className="px-2 py-2 text-right">{formatPaise(i.unit_price)}</td>
                <td className="px-2 py-2 text-right">{lineDiscount(i) ? `− ${formatPaise(lineDiscount(i))}` : "—"}</td>
                <td className="px-2 py-2 text-right">{formatPaise(i.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        )}

        <div className="mt-3 flex justify-between gap-6">
          <div className="max-w-[55%] text-[11px]">
            <p className="text-neutral-600">Amount in words</p>
            <p className="font-semibold">{inWords(o.grand_total)}</p>
            {o.customer_note ? <p className="mt-3 text-neutral-600">Note: {o.customer_note}</p> : null}
          </div>
          <table className="w-64 text-[11px] tabular-nums">
            {gst ? (
              <tbody>
                <tr><td className="py-0.5 text-neutral-600">Taxable amount</td><td className="text-right">{formatPaise(sum("taxable"))}</td></tr>
                {intra ? <><tr><td className="py-0.5 text-neutral-600">CGST</td><td className="text-right">{formatPaise(sum("cgst"))}</td></tr><tr><td className="py-0.5 text-neutral-600">SGST</td><td className="text-right">{formatPaise(sum("sgst"))}</td></tr></> : <tr><td className="py-0.5 text-neutral-600">IGST</td><td className="text-right">{formatPaise(sum("igst"))}</td></tr>}
                <tr><td className="py-0.5 text-neutral-600">Product subtotal</td><td className="text-right">{formatPaise(sum("total"))}</td></tr>
                {o.shipping_total ? <tr><td className="py-0.5 text-neutral-600">Delivery (no GST)</td><td className="text-right">{formatPaise(o.shipping_total)}</td></tr> : null}
                <tr className="border-t-2 border-[#4B0082] text-[13px] font-bold"><td className="pt-1.5">Grand total</td><td className="pt-1.5 text-right">{formatPaise(o.grand_total)}</td></tr>
                {advanceRows}
              </tbody>
            ) : (
            <tbody>
              <tr><td className="py-0.5 text-neutral-600">Subtotal</td><td className="text-right">{formatPaise(o.subtotal)}</td></tr>
              {o.discount_total ? <tr><td className="py-0.5 text-neutral-600">Discount{o.coupon_code ? ` (coupon ${o.coupon_code} applied)` : ""}</td><td className="text-right">− {formatPaise(o.discount_total)}</td></tr> : null}
              <tr><td className="py-0.5 text-neutral-600">Delivery / handling charges</td><td className="text-right">{o.shipping_total ? formatPaise(o.shipping_total) : "Free"}</td></tr>
              <tr className="border-t-2 border-[#4B0082] text-[13px] font-bold"><td className="pt-1.5">Grand total</td><td className="pt-1.5 text-right">{formatPaise(o.grand_total)}</td></tr>
                {advanceRows}
            </tbody>
            )}
          </table>
        </div>
        {gst ? null : <p className="mt-2 text-[10px] text-neutral-600">Prices are inclusive of all applicable taxes.</p>}

        <div className="mt-10 flex items-end justify-between gap-6">
          <div className="max-w-[60%] text-[10px] text-neutral-600">
            <p className="font-semibold text-[#1A0F2E]">Terms</p>
            <p className="whitespace-pre-line">{company.terms || "Warranty, where mentioned, is as per the brand's terms from the date of this bill. Please keep this bill for warranty and service."}</p>
          </div>
          <div className="text-center text-[11px]">
            <div className="h-12" />
            <p className="border-t pt-1">Authorised signatory</p>
            <p className="text-[10px] text-neutral-600">for {seller}</p>
          </div>
        </div>

        <footer className="mt-8 flex items-center justify-between border-t pt-2 text-[10px] text-neutral-500">
          <span>This is a computer-generated {gst ? "invoice" : "bill"}.</span>
          {gst ? <span>Powered by <span className="font-semibold text-[#4B0082]">Motherbits Technologies</span></span> : <span>{est.name} · {est.phone}</span>}
        </footer>
      </article>
    </div>
  );
}

export default function OrderInvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <main className="min-h-screen bg-canvas print:bg-white">
      <Suspense fallback={<div className="mx-auto max-w-[210mm] p-8"><Skeleton className="h-[36rem] rounded-2xl" /></div>}>
        <Invoice params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
