"use client";

import { ActionForm, FieldError } from "@/components/forms/action-form";
import { checkDelhiveryPincodeAction, sendToDelhiveryAction } from "@/features/shipping/delhivery-actions";

const cls =
  "h-10 w-full min-w-0 rounded-lg border bg-white px-3 text-base text-deep outline-none focus-visible:border-royal focus-visible:ring-2 focus-visible:ring-royal/20 sm:text-sm";

export type DelhiveryCardProps = {
  orderId: string;
  pin: string;
  cod: boolean;
  codText: string;
  /** Box from the products' saved sizes (null = not saved on a product). */
  box: { lengthCm: number | null; widthCm: number | null; heightCm: number | null; weightKg: number | null; missing: string[] };
  packageType: string;
  booked: { awb: string; trackingUrl: string | null } | null;
  setupProblem: string | null;
  /** The order-creation data Delhivery would receive (before sending). */
  preview: { shipments: Record<string, string | number>[]; pickup_location: { name: string } } | null;
};

const PREVIEW_ROWS: [string, string][] = [
  ["name", "Customer"], ["phone", "Phone"], ["add", "Address"], ["city", "City"], ["state", "State"], ["pin", "PIN"],
  ["order", "Order no."], ["payment_mode", "Payment"], ["cod_amount", "COD to collect (₹)"], ["total_amount", "Invoice value (₹)"],
  ["products_desc", "Products"], ["quantity", "Units"], ["weight", "Weight (g)"],
  ["shipment_length", "Length (cm)"], ["shipment_width", "Width (cm)"], ["shipment_height", "Height (cm)"], ["shipping_mode", "Mode"],
  ["seller_name", "Seller"], 
];

function Preview({ data }: { data: NonNullable<DelhiveryCardProps["preview"]> }) {
  const s = data.shipments[0] ?? {};
  return (
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer text-sm font-semibold text-deep">Preview: what Delhivery receives</summary>
      <dl className="mt-3 grid grid-cols-[8.5rem_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">Pickup warehouse</dt>
        <dd className="text-deep">{data.pickup_location.name || <span className="text-danger">not set (DELHIVERY_PICKUP_LOCATION)</span>}</dd>
        <dt className="text-muted-foreground">Return address</dt>
        <dd className="text-deep">{s.return_pin ? `${s.return_add}, ${s.return_pin}` : "As saved in your Delhivery account"}</dd>
        {s.hsn_code ? (<><dt className="text-muted-foreground">HSN / GSTIN</dt><dd className="text-deep">{`${s.hsn_code} · ${s.seller_gst_tin ?? ""}`}</dd></>) : null}
        {PREVIEW_ROWS.map(([k, label]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="break-words text-deep">{s[k] === "" || s[k] === undefined || s[k] === 0 && /shipment_|weight/.test(k) ? <span className="text-danger">missing</span> : String(s[k])}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** Manual Delhivery booking: check PIN, then one button to create the shipment. */
export function DelhiveryCard(p: DelhiveryCardProps) {
  if (p.booked) {
    return (
      <div className="flex flex-col gap-2 text-sm">
        <p>
          Sent to Delhivery · AWB <strong className="tabular text-deep">{p.booked.awb}</strong>
        </p>
        <div className="flex flex-wrap gap-2">
          <a href={`/admin/delhivery-label/${encodeURIComponent(p.booked.awb)}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center rounded-lg bg-royal px-3 text-sm font-semibold text-white hover:bg-royal-800">
            Delhivery label (PDF)
          </a>
          {p.booked.trackingUrl ? (
            <a href={p.booked.trackingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center rounded-lg border px-3 text-sm font-semibold text-deep hover:bg-muted">
              Track on Delhivery
            </a>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">Schedule the pickup on the Delhivery panel (or it is picked up on your daily pickup).</p>
      </div>
    );
  }
  const n = (v: number | null) => (v === null ? "" : String(v));
  return (
    <div className="flex flex-col gap-4 text-sm">
      {p.setupProblem ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{p.setupProblem}</p> : null}
      {p.preview ? <Preview data={p.preview} /> : null}
      <ActionForm action={checkDelhiveryPincodeAction} submitLabel="Check PIN with Delhivery" pendingLabel="Checking…" submitClassName="bg-white text-royal border border-royal-200 hover:bg-royal-50">
        <input type="hidden" name="pin" value={p.pin} />
        <input type="hidden" name="cod" value={p.cod ? "1" : "0"} />
        <p className="text-muted-foreground">
          Deliver to PIN <strong className="text-deep">{p.pin || "—"}</strong> · {p.codText}
        </p>
      </ActionForm>

      <ActionForm
        action={sendToDelhiveryAction}
        submitLabel="Send to Delhivery"
        pendingLabel="Sending…"
        confirm="Book this order with Delhivery now? The customer's name, phone, address, COD amount and the box size below are sent."
      >
        {(state) => (
          <div className="flex flex-col gap-3">
            <input type="hidden" name="orderId" value={p.orderId} />
            {p.box.missing.length ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                No box size saved for: {p.box.missing.join(", ")}. Enter it below (or save it on the product for next time).
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">Box filled from the product sizes{p.packageType ? ` (${p.packageType})` : ""}. Change it if you pack differently.</p>
            )}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([
                ["length", "Length cm", p.box.lengthCm],
                ["width", "Width cm", p.box.widthCm],
                ["height", "Height cm", p.box.heightCm],
                ["weight", "Weight kg", p.box.weightKg],
              ] as const).map(([name, label, v]) => (
                <label key={name} className="flex flex-col gap-1 text-xs font-medium text-deep">
                  {label}
                  <input name={name} inputMode="decimal" defaultValue={n(v)} required className={cls} />
                  <FieldError state={state} name={name} />
                </label>
              ))}
            </div>
          </div>
        )}
      </ActionForm>
    </div>
  );
}
