import { amountInWords } from "@/features/billing/gst-invoice";
import { BILL_PAYMENT_METHODS, type Bill } from "@/features/billing/bills";
import { formatDate, formatPaise } from "@/lib/format";
import { parseWarrantyMonths } from "@/features/orders/warranty-left";

type Shop = { name: string; address: string; phone: string };

const WARRANTY_TERMS = "Warranty, where mentioned, is as per the brand's terms from the date of this bill. Please keep this bill for warranty and service.";

/**
 * The standard KING DAY bill (counter Sale / Service bill): same layout as the website order bill
 * and the GST tax invoice. Used for the staff print and for the customer's "My Bills" view.
 */
export function KingDayBillDoc({ b, shop, terms }: { b: Bill; shop: Shop; terms?: string }) {
  const label = (v: string) => BILL_PAYMENT_METHODS.find((m) => m.value === v)?.label ?? v;
  const balance = b.grand_total - b.amount_paid;
  const cancelled = b.status === "cancelled";
  return (
    <article data-paper className="relative mx-auto max-w-[210mm] bg-white p-[12mm] text-[12px] leading-snug text-[#1A0F2E] shadow-card print:max-w-none print:p-0 print:shadow-none">
      {cancelled ? (
        <p aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center text-[90px] font-black tracking-widest text-red-500/10 uppercase -rotate-12">Cancelled</p>
      ) : null}
      <header className="flex items-start justify-between gap-6 border-b-2 border-[#4B0082] pb-4">
        <div className="max-w-[60%]">
          {/* eslint-disable-next-line @next/next/no-img-element -- official logo file, printed */}
          <img src="/brand/kingday-horizontal-color.svg" alt="KING DAY" className="h-11 w-auto" />
          <p className="mt-2 text-base font-bold">{shop.name}</p>
          {shop.address ? <p className="text-[11px] text-neutral-600">{shop.address}</p> : null}
          {shop.phone ? <p className="text-[11px] text-neutral-600">Phone: {shop.phone}</p> : null}
        </div>
        <div className="text-right">
          <p className="text-xl font-bold tracking-wide text-[#4B0082] uppercase">{b.kind === "service" ? "Service Bill" : "Bill"}</p>
          <table className="mt-2 ml-auto text-[11px]">
            <tbody>
              <tr><td className="pr-3 text-neutral-600">Bill no.</td><td className="font-mono font-semibold">{b.bill_number}</td></tr>
              <tr><td className="pr-3 text-neutral-600">Date</td><td>{formatDate(new Date(b.created_at))}</td></tr>
              {b.customer_code ? <tr><td className="pr-3 text-neutral-600">Customer ID</td><td className="font-mono">{b.customer_code}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </header>

      <section className="grid grid-cols-[3fr_2fr] border-b">
        <div className="py-3 pr-4">
          <p className="text-[10px] font-bold tracking-wider text-[#4B0082] uppercase">Bill to</p>
          <p className="mt-1 text-[13px] font-bold">{b.customer_name}</p>
          {b.customer_phone ? <p>Phone: {b.customer_phone}</p> : null}
          {b.customer_address ? <p className="whitespace-pre-line">{b.customer_address}</p> : null}
        </div>
        {b.vehicle ? (
          <div className="border-l py-3 pl-4">
            <p className="text-[10px] font-bold tracking-wider text-[#4B0082] uppercase">Vehicle / product</p>
            <p className="mt-1 font-semibold">{b.vehicle}</p>
          </div>
        ) : <div />}
      </section>

      <table className="mt-4 w-full border-collapse text-[11px]">
        <thead>
          <tr className="bg-[#4B0082] text-left text-white">
            <th className="w-8 px-2 py-1.5 font-semibold">#</th>
            <th className="px-2 py-1.5 font-semibold">Description</th>
            <th className="w-12 px-2 py-1.5 text-right font-semibold">Qty</th>
            <th className="w-24 px-2 py-1.5 text-right font-semibold">Rate</th>
            <th className="w-24 px-2 py-1.5 text-right font-semibold">Amount</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {b.items.map((i, n) => (
            <tr key={i.id} className="border-b align-top">
              <td className="px-2 py-2">{n + 1}</td>
              <td className="px-2 py-2">
                <p className="font-semibold">{i.description}</p>
                {i.sku || i.cycle_size ? <p className="text-[10px] text-neutral-600">{[i.sku && `SKU: ${i.sku}`, i.cycle_size && `Size: ${i.cycle_size}`].filter(Boolean).join(" · ")}</p> : null}
                {i.warranty ? <p className="text-[10px] text-neutral-600">Warranty: {i.warranty.replace(/^warranty[:\s-]*/i, "")}</p> : null}
              </td>
              <td className="px-2 py-2 text-right">{i.quantity}</td>
              <td className="px-2 py-2 text-right">{formatPaise(i.unit_price)}</td>
              <td className="px-2 py-2 text-right">{formatPaise(i.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 flex justify-between gap-6">
        <div className="max-w-[55%] text-[11px]">
          <p className="text-neutral-600">Amount in words</p>
          <p className="font-semibold">{amountInWords(b.grand_total)}</p>
          {b.note ? <p className="mt-3 text-neutral-600">Note: {b.note}</p> : null}
          {cancelled && b.cancel_reason ? <p className="mt-3 font-semibold text-red-700">Cancelled: {b.cancel_reason}</p> : null}
        </div>
        <table className="w-64 text-[11px] tabular-nums">
          <tbody>
            <tr><td className="py-0.5 text-neutral-600">Subtotal</td><td className="text-right">{formatPaise(b.subtotal)}</td></tr>
            {b.discount ? <tr><td className="py-0.5 text-neutral-600">Discount</td><td className="text-right">− {formatPaise(b.discount)}</td></tr> : null}
            <tr className="border-t-2 border-[#4B0082] text-[13px] font-bold"><td className="pt-1.5">Grand total</td><td className="pt-1.5 text-right">{formatPaise(b.grand_total)}</td></tr>
            {b.payments.map((p) => (
              <tr key={p.position}><td className="py-0.5 text-neutral-600">Paid · {label(p.method)}{p.method === "advance" && p.reference ? ` (${p.reference})` : ""}</td><td className="text-right">{formatPaise(p.amount)}</td></tr>
            ))}
            {balance > 0 ? (
              <tr className="font-bold"><td className="py-0.5">Balance due</td><td className="text-right">{formatPaise(balance)}</td></tr>
            ) : (
              <tr><td className="py-0.5 text-neutral-600">Balance</td><td className="text-right">Paid in full</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[10px] text-neutral-600">Prices are inclusive of all applicable taxes.</p>

      {/* Warranty section: always printed, one row per item. */}
      <section className="mt-5 break-inside-avoid">
        <h2 className="border-b-2 border-[#4B0082] pb-1 text-[12px] font-bold tracking-wide text-[#4B0082] uppercase">Warranty details</h2>
        <table className="mt-1 w-full text-[11px]">
          <thead>
            <tr className="text-left text-neutral-600"><th className="px-2 py-1 w-8">#</th><th className="px-2 py-1">Item</th><th className="px-2 py-1">Warranty (period &amp; what is covered)</th><th className="px-2 py-1 text-right">Valid till</th></tr>
          </thead>
          <tbody>
            {b.items.map((i, n) => {
              const w = i.warranty ? i.warranty.replace(/^warranty[:\s-]*/i, "") : "";
              const months = w ? parseWarrantyMonths(w) : null;
              const till = months ? new Date(new Date(b.created_at).setMonth(new Date(b.created_at).getMonth() + months)) : null;
              return (
                <tr key={i.id} className="border-t">
                  <td className="px-2 py-1">{n + 1}</td>
                  <td className="px-2 py-1 font-semibold">{i.description}</td>
                  <td className="px-2 py-1">{w || <span className="text-neutral-500">No warranty</span>}</td>
                  <td className="px-2 py-1 text-right">{till ? formatDate(till) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-1 text-[10px] text-neutral-600">Keep this bill for warranty claims. Warranty starts from the bill date and does not cover physical damage, water damage or misuse.</p>
      </section>

      <div className="mt-10 flex items-end justify-between gap-6">
        <div className="max-w-[60%] text-[10px] text-neutral-600">
          <p className="font-semibold text-[#1A0F2E]">Terms</p>
          <p className="whitespace-pre-line">{terms || WARRANTY_TERMS}</p>
        </div>
        <div className="text-center text-[11px]">
          <div className="h-12" />
          <p className="border-t pt-1">Authorised signatory</p>
          <p className="text-[10px] text-neutral-600">for {shop.name}</p>
        </div>
      </div>

      <footer className="mt-8 flex items-center justify-between border-t pt-2 text-[10px] text-neutral-500">
        <span>This is a computer-generated bill. Thank you for shopping with us.</span>
        <span>{[shop.name, shop.phone].filter(Boolean).join(" · ")}</span>
      </footer>
    </article>
  );
}
