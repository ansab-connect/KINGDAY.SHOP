"use client";

import { setWaOrderStatusAction } from "@/features/wa/actions";
import { btnCls, btnOutline, Spin, Status, useAction } from "@/components/admin/wa/ui";

/** Staff check the UPI app, then mark paid (customer gets a confirmation) or cancel. */
export function WaOrderActions({ id, status }: { id: string; status: string }) {
  const { pending, msg, run } = useAction();
  if (status === "paid" || status === "cancelled") return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnCls} disabled={pending} onClick={() => run(() => setWaOrderStatusAction(id, "paid"), "Marked paid. Customer informed.")}>
          <Spin on={pending} /> Mark paid
        </button>
        <button type="button" className={btnOutline} disabled={pending} onClick={() => run(() => setWaOrderStatusAction(id, "cancelled"), "Cancelled.")}>
          Cancel
        </button>
      </div>
      <Status msg={msg} />
    </div>
  );
}
