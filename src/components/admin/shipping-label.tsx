"use client";

import { useState } from "react";
import { LABEL_PAPERS, PaperSize } from "@/components/admin/paper-size";
import { PrintButton } from "@/components/admin/print-button";
import { formatPaise } from "@/lib/format";

export type LabelAddress = {
  name: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  pin: string;
};

export type ShippingLabelProps = {
  orderId: string;
  orderNumber: string;
  placedAt: string;
  address: LabelAddress;
  /** Default from the order's real payment state. */
  paid: boolean;
  grandTotal: number;
  courier: string;
  tracking: string;
  items: { id: string; text: string }[];
  units: number;
  /** Default ship-from (sender) address, from company settings. */
  from: string;
};

const COURIERS = ["India Post", "DTDC", "Delhivery", "Blue Dart", "Professional Courier", "ST Courier", "Ekart", "Xpressbees", "Local courier"];

const input = "h-9 w-full rounded-md border border-neutral-300 bg-white px-2 text-sm text-neutral-900 focus:border-royal focus:outline-none";

/** Editable 100 × 150 mm shipping label. The form is screen-only; edits change this label, not the order. */
export function ShippingLabel(p: ShippingLabelProps) {
  const [a, setA] = useState<LabelAddress>(p.address);
  const [paid, setPaid] = useState(p.paid);
  const [codRupees, setCodRupees] = useState(String(Math.round(p.grandTotal / 100)));
  const [courier, setCourier] = useState(p.courier);
  const [tracking, setTracking] = useState(p.tracking);
  const [showValue, setShowValue] = useState(false);
  const [from, setFrom] = useState(p.from);

  const codPaise = Math.max(0, Math.round(Number(codRupees.replace(/[^\d.]/g, "")) * 100) || 0);
  const set = (k: keyof LabelAddress) => (e: React.ChangeEvent<HTMLInputElement>) => setA((s) => ({ ...s, [k]: e.target.value }));
  const field = (k: keyof LabelAddress, label: string, extra?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="flex flex-col gap-1 text-xs font-semibold text-neutral-700">
      {label}
      <input className={input} value={a[k]} onChange={set(k)} {...extra} />
    </label>
  );

  return (
    <div className="mx-auto flex max-w-[960px] flex-wrap items-start justify-center gap-6 px-4 print:block print:max-w-none print:p-0">
      <form className="no-print w-full max-w-[380px] rounded-xl bg-white p-4 shadow" onSubmit={(e) => e.preventDefault()} aria-label="Label details">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h1 className="text-base font-bold text-neutral-900">Label for {p.orderNumber}</h1>
          <a href={`/admin/orders/${p.orderId}#delivery`} className="text-xs font-semibold text-royal hover:underline">Edit order</a>
        </div>
        <p className="mb-3 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
          Changes here apply to this label only. To change the order itself, use Edit order.
        </p>

        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="mb-1 text-sm font-bold text-neutral-900">Deliver to</legend>
          <div className="col-span-2">{field("name", "Name", { autoComplete: "off" })}</div>
          <div className="col-span-2">{field("phone", "Phone", { inputMode: "tel" })}</div>
          <div className="col-span-2">{field("line1", "Address line 1")}</div>
          <div className="col-span-2">{field("line2", "Address line 2")}</div>
          <div className="col-span-2">{field("landmark", "Landmark")}</div>
          {field("city", "City")}
          {field("state", "State")}
          {field("pin", "PIN code", { inputMode: "numeric", maxLength: 6 })}
          <div className="flex items-end">
            <button type="button" onClick={() => setA(p.address)} className="h-9 w-full rounded-md border border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">
              Reset address
            </button>
          </div>
        </fieldset>

        <fieldset className="mt-4">
          <legend className="mb-1 text-sm font-bold text-neutral-900">Payment</legend>
          <div className="flex gap-2">
            {[
              { v: true, t: "Paid (prepaid)" },
              { v: false, t: "COD (collect cash)" },
            ].map((o) => (
              <label key={o.t} className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-md border px-2 py-2 text-sm font-semibold ${paid === o.v ? "border-royal bg-royal/10 text-royal" : "border-neutral-300 text-neutral-700"}`}>
                <input type="radio" name="payment" className="sr-only" checked={paid === o.v} onChange={() => setPaid(o.v)} />
                {o.t}
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-neutral-600">Order is {p.paid ? "paid" : "not paid yet"}.</p>
          {!paid ? (
            <label className="mt-2 flex flex-col gap-1 text-xs font-semibold text-neutral-700">
              Amount to collect (₹)
              <input className={input} inputMode="decimal" value={codRupees} onChange={(e) => setCodRupees(e.target.value)} />
            </label>
          ) : null}
        </fieldset>

        <fieldset className="mt-4 grid gap-2">
          <legend className="mb-1 text-sm font-bold text-neutral-900">Delivery partner</legend>
          <label className="flex flex-col gap-1 text-xs font-semibold text-neutral-700">
            Courier
            <input className={input} list="label-couriers" placeholder="India Post, DTDC, Delhivery…" value={courier} onChange={(e) => setCourier(e.target.value)} />
            <datalist id="label-couriers">
              {COURIERS.map((c) => <option key={c} value={c} />)}
            </datalist>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-neutral-700">
            Tracking / AWB number (optional)
            <input className={input} value={tracking} onChange={(e) => setTracking(e.target.value)} />
          </label>
        </fieldset>

        <fieldset className="mt-4">
          <legend className="mb-1 text-sm font-bold text-neutral-900">Product value</legend>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-neutral-800">
            <input type="checkbox" className="size-4 accent-royal" checked={showValue} onChange={(e) => setShowValue(e.target.checked)} />
            Show order value ({formatPaise(p.grandTotal)}) on the label
          </label>
        </fieldset>

        <fieldset className="mt-4">
          <legend className="mb-1 text-sm font-bold text-neutral-900">From (sender)</legend>
          <textarea className={`${input} h-auto py-1.5`} rows={4} value={from} onChange={(e) => setFrom(e.target.value)} />
          <button type="button" onClick={() => setFrom(p.from)} className="mt-1 text-xs font-semibold text-royal hover:underline">Reset to company address</button>
        </fieldset>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
          <PaperSize papers={LABEL_PAPERS} name="label" />
          <PrintButton label="Download / Print" />
        </div>
      </form>

      <article data-paper className="flex h-[150mm] w-[100mm] shrink-0 flex-col overflow-hidden bg-white p-[5mm] font-sans text-black shadow-lg print:shadow-none">
        <header className="flex items-center justify-between border-b-2 border-black pb-2">
          <span className="text-xl font-extrabold tracking-[0.18em]">KING DAY</span>
          <span className={`rounded px-2 py-1 text-sm font-extrabold ${paid ? "border-2 border-black" : "bg-black text-white"}`}>
            {paid ? "PAID" : `COD ${formatPaise(codPaise)}`}
          </span>
        </header>

        {courier.trim() || tracking.trim() ? (
          <section className="mt-2 border-[3px] border-black px-2 py-1.5 text-center">
            <p className="text-[9px] font-bold tracking-widest uppercase">Delivery partner</p>
            <p className="text-2xl leading-tight font-black tracking-wide uppercase">{courier.trim() || "Courier"}</p>
            {tracking.trim() ? <p className="font-mono text-[13px] font-bold">AWB / Tracking: {tracking.trim()}</p> : null}
          </section>
        ) : null}

        <section className="mt-3 flex-1">
          <p className="text-[10px] font-bold tracking-widest text-neutral-600 uppercase">Deliver to</p>
          <p className="mt-1 text-lg leading-tight font-extrabold">{a.name}</p>
          <p className="mt-1 text-[13px] leading-snug">
            {[a.line1, a.line2].filter((s) => s.trim()).join(", ")}
            {a.landmark.trim() ? <><br />Near {a.landmark}</> : null}
            <br />
            {[a.city, a.state].filter((s) => s.trim()).join(", ")}
          </p>
          <p className="mt-2 text-2xl font-extrabold tracking-wider">PIN {a.pin}</p>
          <p className="mt-1 text-base font-bold">Ph: {a.phone}</p>
        </section>

        <section className="mt-2 border-t-2 border-dashed border-black pt-2 text-[12px]">
          <div className="flex justify-between">
            <span className="font-bold">Order {p.orderNumber}</span>
            <span>{p.placedAt}</span>
          </div>
          <ul className="mt-1 max-h-[22mm] overflow-hidden">
            {p.items.slice(0, 4).map((i) => <li key={i.id} className="truncate">{i.text}</li>)}
            {p.items.length > 4 ? <li>+ {p.items.length - 4} more</li> : null}
          </ul>
          <p className="mt-1 font-bold">
            {p.units} item{p.units === 1 ? "" : "s"} · {paid ? "PAID, do not collect cash" : `Collect ${formatPaise(codPaise)} in cash`}
          </p>
          {showValue ? <p className="font-bold">Order value: {formatPaise(p.grandTotal)}</p> : null}
        </section>

        <footer className="mt-2 border-t-2 border-black pt-2 text-[10px] leading-snug whitespace-pre-line">
          <span className="font-bold">FROM: </span>
          {from.trim()}
        </footer>
      </article>
    </div>
  );
}
