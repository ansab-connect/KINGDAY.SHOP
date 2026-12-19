"use client";

import { ActionForm, FieldError } from "@/components/forms/action-form";
import { useEffect, useState, useTransition } from "react";
import { cancelCourierShipmentAction, courierAreaCheckAction, estimateDelhiveryChargeAction, sendToDelhiveryAction } from "@/features/shipping/delhivery-actions";
import type { SrRate } from "@/features/shipping/shiprocket-payload";
import { DelhiveryPickupsPanel } from "./delhivery-pickups-panel";

const cls =
  "h-10 w-full min-w-0 rounded-lg border bg-white px-3 text-base text-deep outline-none focus-visible:border-royal focus-visible:ring-2 focus-visible:ring-royal/20 sm:text-sm";

export type DelhiveryCardProps = {
  orderId: string;
  pin: string;
  cod: boolean;
  codText: string;
  /** Box from the products' saved sizes (null = not saved on a product). */
  box: {
    lengthCm: number | null;
    widthCm: number | null;
    heightCm: number | null;
    weightKg: number | null;
    missing: string[];
  };
  packageType: string;
  booked: { carrier: string; awb: string; trackingUrl: string | null; labelHref: string } | null;
  /** Shiprocket: setup problem (missing keys) and its pickup locations. */
  shiprocket: { setupProblem: string | null; pickups: { name: string; pin: string; city: string; address: string }[] };
  setupProblem: string | null;
  /** The order-creation data Delhivery would receive (before sending), prefilled in the form. */
  preview: {
    shipments: Record<string, string | number>[];
    pickup_location: { name: string };
  } | null;
  /** Delhivery charge: estimate before sending, or saved with the AWB. */
  charge: string | null;
  /** Pickup locations registered with Delhivery (default first). */
  pickups: { name: string; pin: string; city: string; address: string }[];
  /** Company phone/email, prefilled when registering a new pickup location. */
  contact: { phone: string; email: string } | null;
};

/** Checks, as soon as a courier is chosen, whether it delivers to the order's PIN (and COD if needed). */
function AreaCheck({ courier, pin, cod, pickupPin, weightKg }: { courier: string; pin: string; cod: boolean; pickupPin: string; weightKg: number }) {
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [n, setN] = useState(0);
  useEffect(() => {
    start(async () => setRes(await courierAreaCheckAction(courier, pin, cod, pickupPin, weightKg)));
  }, [courier, pin, cod, pickupPin, weightKg, n]);
  return (
    <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm ${pending || !res ? "bg-muted" : res.ok ? "bg-green-50 text-green-900" : "bg-red-50 text-red-800"}`}>
      <span>{pending || !res ? `Checking if ${courier} delivers to ${pin}…` : `${res.ok ? "✓" : "✗"} ${res.text}`}</span>
      <button type="button" disabled={pending} onClick={() => setN((x) => x + 1)} className="h-7 rounded-md border bg-white px-2 text-xs font-semibold text-royal disabled:opacity-60">
        Check again
      </button>
    </div>
  );
}

/** Shows the courier's approximate charge; "Recalculate" uses the values now in the form.
 *  For Shiprocket it lists the couriers with their rates to choose from. */
function ChargeBox({ courier }: { courier: string }) {
  const [res, setRes] = useState<{ text: string; rates?: SrRate[]; recommended?: number | null } | null>(null);
  const [pick, setPick] = useState<number>(0);
  const [pending, start] = useTransition();
  const chosen = res?.rates?.find((r) => r.courierId === pick) ?? null;
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-royal-50 px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p>
          <span className="font-semibold text-deep">{courier} charge: </span>
          <span className="text-deep">{pending ? "Checking…" : (res?.text ?? "Choose the pickup location to see the charge")}</span>
        </p>
        <button
          type="button"
          disabled={pending}
          onClick={(e) => {
            const form = e.currentTarget.closest("form");
            if (!form) return;
            const fd = new FormData(form);
            start(async () => {
              const r = await estimateDelhiveryChargeAction(fd);
              setRes(r);
              setPick(r.rates?.length ? (r.rates.find((x) => x.courierId === r.recommended)?.courierId ?? r.rates[0].courierId) : 0);
            });
          }}
          className="h-8 rounded-md border border-royal-200 bg-white px-2 text-xs font-semibold text-royal hover:bg-royal-50 disabled:opacity-60"
        >
          Recalculate
        </button>
      </div>
      {courier === "Shiprocket" && res?.rates?.length ? (
        <label className="flex flex-col gap-1 text-xs font-medium text-deep">
          Courier (Shiprocket)
          <select name="sr_courier" value={pick} onChange={(e) => setPick(Number(e.target.value))} className={cls}>
            {res.rates.map((r) => (
              <option key={r.courierId} value={r.courierId}>
                ₹{r.total} · {r.name}
                {r.cod ? ` (COD ₹${r.cod})` : ""}
                {r.etd ? ` · by ${r.etd}` : r.days ? ` · ${r.days} days` : ""}
                {r.courierId === res.recommended ? " · recommended" : ""}
              </option>
            ))}
          </select>
          <input type="hidden" name="sr_rate" value={chosen?.total ?? 0} />
        </label>
      ) : null}
    </div>
  );
}

/** Manual Delhivery booking: everything prefilled from the order and editable; one button sends it. */
export function DelhiveryCard(p: DelhiveryCardProps) {
  const [courier, setCourier] = useState<"Delhivery" | "Shiprocket">("Delhivery");
  if (p.booked) {
    return (
      <div className="flex flex-col gap-2 text-sm">
        <p>
          Sent with {p.booked.carrier} · AWB{" "}
          <strong className="tabular text-deep">{p.booked.awb}</strong>
        </p>
        <p className="rounded-lg bg-royal-50 px-3 py-2 text-deep">
          <span className="font-semibold">Courier charge: </span>
          {p.charge ?? "not saved (sent before this update). Add the product box size to see an estimate."}
        </p>
        <div className="flex flex-wrap gap-2">
          <a
            href={p.booked.labelHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center rounded-lg bg-royal px-3 text-sm font-semibold text-white hover:bg-royal-800"
          >
            Shipping label (PDF)
          </a>
          {p.booked.trackingUrl ? (
            <a
              href={p.booked.trackingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center rounded-lg border px-3 text-sm font-semibold text-deep hover:bg-muted"
            >
              Track
            </a>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground">
          Pickup: Shiprocket bookings request it automatically; for Delhivery schedule it on the Delhivery panel (or your daily pickup).
        </p>
        <ActionForm
          action={cancelCourierShipmentAction}
          submitLabel="Cancel this shipment"
          pendingLabel="Cancelling…"
          confirm={`Cancel AWB ${p.booked.awb} with the courier? Only before pickup. You can send the order again after.`}
          submitClassName="bg-white text-red-700 border border-red-200 hover:bg-red-50"
        >
          <input type="hidden" name="orderId" value={p.orderId} />
        </ActionForm>
        <DelhiveryPickupsPanel pickups={p.pickups} contact={p.contact} />
      </div>
    );
  }
  const s = p.preview?.shipments[0] ?? {};
  const v = (k: string) =>
    s[k] === undefined || s[k] === null ? "" : String(s[k]);
  const n = (x: number | null) => (x === null ? "" : String(x));
  const field = (
    name: string,
    label: string,
    value: string,
    state: Parameters<typeof FieldError>[0]["state"],
    extra: React.InputHTMLAttributes<HTMLInputElement> = {},
    wide = false,
  ) => (
    <label
      key={name}
      className={`flex flex-col gap-1 text-xs font-medium text-deep ${wide ? "col-span-2 sm:col-span-4" : "col-span-2"}`}
    >
      {label}
      <input name={name} defaultValue={value} className={cls} {...extra} />
      <FieldError state={state} name={name} />
    </label>
  );
  return (
    <div className="flex flex-col gap-4 text-sm">
      {p.setupProblem ? (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">
          {p.setupProblem}
        </p>
      ) : null}
      <p className="text-muted-foreground">
        Deliver to PIN <strong className="text-deep">{p.pin || "—"}</strong> · {p.codText}
      </p>

      <ActionForm
        action={sendToDelhiveryAction}
        submitLabel={`Send with ${courier}`}
        pendingLabel="Sending…"
        confirm={`Book this shipment with ${courier} now with the details above?`}
      >
        {(state) => (
          <div className="flex flex-col gap-3">
            <input type="hidden" name="orderId" value={p.orderId} />
            <p className="text-xs text-muted-foreground">
              Filled from the order. Change anything here before sending;
              changes go to Delhivery only (the order stays as it is). Return
              address as saved in Delhivery for the pickup.
            </p>
            <label className="flex flex-col gap-1 text-xs font-medium text-deep">
              Courier
              <select
                name="courier"
                value={courier}
                onChange={(e) => setCourier(e.target.value as "Delhivery" | "Shiprocket")}
                className={cls}
              >
                <option value="Delhivery">Delhivery</option>
                <option value="Shiprocket">Shiprocket{p.shiprocket.setupProblem ? " (not set up)" : ""}</option>
              </select>
            </label>
            <AreaCheck courier={courier} pin={p.pin} cod={p.cod} pickupPin={p.shiprocket.pickups[0]?.pin ?? ""} weightKg={p.box.weightKg ?? 0} />
            {courier === "Shiprocket" && p.shiprocket.setupProblem ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{p.shiprocket.setupProblem}</p>
            ) : null}
            <label className="flex flex-col gap-1 text-xs font-medium text-deep">
              Pickup location (where the courier collects the parcel)
              <select
                key={courier}
                name="pickup"
                defaultValue=""
                required
                className={cls}
                onChange={(e) => {
                  // Show the charge from the chosen pickup straight away.
                  const btn = [...(e.currentTarget.form?.querySelectorAll("button") ?? [])].find((b) => b.textContent?.trim() === "Recalculate");
                  btn?.click();
                }}
              >
                <option value="" disabled>
                  Choose pickup location
                </option>
                {(courier === "Shiprocket" ? p.shiprocket.pickups : p.pickups).map((k) => (
                  <option key={k.name} value={k.name}>
                    {k.name}
                    {k.city || k.pin
                      ? ` · ${[k.city, k.pin].filter(Boolean).join(" ")}`
                      : ""}
                  </option>
                ))}
              </select>
              <FieldError state={state} name="pickup" />
            </label>
            <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <legend className="mb-1 text-sm font-semibold text-deep">
                Deliver to
              </legend>
              {field("name", "Customer name", v("name"), state, {
                required: true,
                maxLength: 100,
              })}
              {field("phone", "Phone", v("phone"), state, {
                required: true,
                inputMode: "tel",
                maxLength: 14,
              })}
              {field(
                "add",
                "Address",
                v("add"),
                state,
                { required: true, maxLength: 400 },
                true,
              )}
              {field("city", "City", v("city"), state, {
                required: true,
                maxLength: 60,
              })}
              {field("state", "State", v("state"), state, {
                required: true,
                maxLength: 60,
              })}
              {field("pin", "PIN code", v("pin"), state, {
                required: true,
                inputMode: "numeric",
                maxLength: 6,
              })}
            </fieldset>
            <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <legend className="mb-1 text-sm font-semibold text-deep">
                Payment &amp; products
              </legend>
              <label className="col-span-2 flex flex-col gap-1 text-xs font-medium text-deep">
                Payment
                <select
                  name="payment_mode"
                  defaultValue={v("payment_mode") || "COD"}
                  className={cls}
                >
                  <option value="COD">COD (courier collects cash)</option>
                  <option value="Prepaid">Prepaid (nothing to collect)</option>
                </select>
              </label>
              {field(
                "cod_amount",
                "COD to collect (₹)",
                v("cod_amount"),
                state,
                { inputMode: "decimal", maxLength: 9 },
              )}
              {field(
                "total_amount",
                "Invoice value (₹)",
                v("total_amount"),
                state,
                { required: true, inputMode: "decimal", maxLength: 9 },
              )}
              {field(
                "products_desc",
                "Products",
                v("products_desc"),
                state,
                { required: true, maxLength: 300 },
                true,
              )}
              {field("seller_name", "Seller name", v("seller_name"), state, {
                required: true,
                maxLength: 100,
              })}
            </fieldset>
            {p.box.missing.length ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                No box size saved for: {p.box.missing.join(", ")}. Enter it
                below (or save it on the product for next time).
              </p>
            ) : null}
            <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <legend className="mb-1 text-sm font-semibold text-deep">
                Box{p.packageType ? ` (${p.packageType})` : ""}
              </legend>
              {(
                [
                  ["length", "Length cm", p.box.lengthCm],
                  ["width", "Width cm", p.box.widthCm],
                  ["height", "Height cm", p.box.heightCm],
                  ["weight", "Weight kg", p.box.weightKg],
                ] as const
              ).map(([name, label, val]) => (
                <label
                  key={name}
                  className="flex flex-col gap-1 text-xs font-medium text-deep"
                >
                  {label}
                  <input
                    name={name}
                    inputMode="decimal"
                    defaultValue={n(val)}
                    required
                    className={cls}
                  />
                  <FieldError state={state} name={name} />
                </label>
              ))}
            </fieldset>
            <ChargeBox key={courier} courier={courier} />
          </div>
        )}
      </ActionForm>

      <DelhiveryPickupsPanel pickups={p.pickups} contact={p.contact} />
    </div>
  );
}
