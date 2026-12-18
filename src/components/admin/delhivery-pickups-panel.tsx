"use client";

import { ActionForm, FieldError } from "@/components/forms/action-form";
import { editDelhiveryPickupAction, registerDelhiveryPickupAction } from "@/features/shipping/delhivery-actions";

const cls =
  "h-10 w-full min-w-0 rounded-lg border bg-white px-3 text-base text-deep outline-none focus-visible:border-royal focus-visible:ring-2 focus-visible:ring-royal/20 sm:text-sm";

type Pickup = { name: string; pin: string; city: string; address: string };
type State = Parameters<typeof FieldError>[0]["state"];

function Field(p: { name: string; label: string; value: string; state: State; wide?: boolean; extra?: React.InputHTMLAttributes<HTMLInputElement> }) {
  return (
    <label className={`flex flex-col gap-1 text-xs font-medium text-deep ${p.wide ? "col-span-2 sm:col-span-4" : "col-span-2"}`}>
      {p.label}
      <input name={p.name} defaultValue={p.value} className={cls} {...p.extra} />
      <FieldError state={p.state} name={p.name} />
    </label>
  );
}

/** Pickup locations (Delhivery warehouses): see, edit and add them here instead of on the Delhivery panel. */
export function DelhiveryPickupsPanel({ pickups, contact }: { pickups: Pickup[]; contact: { phone: string; email: string } | null }) {
  const mb = !pickups.some((k) => /MOTHERBITS/i.test(k.name));
  return (
    <details className="rounded-lg border px-3 py-2">
      <summary className="cursor-pointer text-sm font-semibold text-deep">Pickup locations ({pickups.length}) · Edit / Add</summary>
      <ul className="mt-2 flex flex-col gap-2">
        {pickups.map((k) => (
          <li key={k.name} className="rounded-lg bg-muted/40 px-3 py-2">
            <details>
              <summary className="cursor-pointer text-sm">
                <strong className="text-deep">{k.name}</strong>
                <span className="text-muted-foreground"> · {[k.address, k.city, k.pin].filter(Boolean).join(", ") || "saved in Delhivery"}</span>
                <span className="ml-2 text-xs font-semibold text-royal">Edit</span>
              </summary>
              <ActionForm action={editDelhiveryPickupAction} submitLabel="Save in Delhivery" pendingLabel="Saving…" confirm={`Change ${k.name} in Delhivery?`}>
                {(state) => (
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <input type="hidden" name="name" value={k.name} />
                    <p className="col-span-2 text-xs text-muted-foreground sm:col-span-4">
                      Name <strong className="text-deep">{k.name}</strong> can&apos;t be changed (Delhivery doesn&apos;t allow it; add a new pickup instead). Type the full address: it replaces the one saved in Delhivery.
                    </p>
                    <Field name="address" label="Address" value={k.address} state={state} wide extra={{ required: true, maxLength: 300 }} />
                    <Field name="city" label="City" value={k.city} state={state} extra={{ required: true, maxLength: 60 }} />
                    <Field name="pin" label="PIN code" value={k.pin} state={state} extra={{ required: true, inputMode: "numeric", maxLength: 6 }} />
                    <Field name="phone" label="Phone" value={contact?.phone ?? ""} state={state} extra={{ required: true, inputMode: "tel", maxLength: 14 }} />
                  </div>
                )}
              </ActionForm>
            </details>
          </li>
        ))}
      </ul>
      <details className="mt-3 rounded-lg border px-3 py-2">
        <summary className="cursor-pointer text-sm font-semibold text-royal">+ Add a pickup location</summary>
        <ActionForm action={registerDelhiveryPickupAction} submitLabel="Register with Delhivery" pendingLabel="Registering…" confirm="Register this pickup location with Delhivery?">
          {(state) => (
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Field name="name" label="Name (as in Delhivery)" value={mb ? "MOTHERBITS" : ""} state={state} extra={{ required: true, maxLength: 60 }} />
              <Field name="phone" label="Phone" value={contact?.phone ?? ""} state={state} extra={{ required: true, inputMode: "tel", maxLength: 14 }} />
              <Field name="address" label="Address" value="" state={state} wide extra={{ required: true, maxLength: 300 }} />
              <Field name="city" label="City" value="" state={state} extra={{ required: true, maxLength: 60 }} />
              <Field name="state" label="State" value="Kerala" state={state} extra={{ required: true, maxLength: 60 }} />
              <Field name="pin" label="PIN code" value="" state={state} extra={{ required: true, inputMode: "numeric", maxLength: 6 }} />
              <Field name="email" label="Email" value={contact?.email ?? ""} state={state} extra={{ required: true, type: "email", maxLength: 120 }} />
            </div>
          )}
        </ActionForm>
      </details>
    </details>
  );
}
