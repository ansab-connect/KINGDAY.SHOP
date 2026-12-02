import type { Metadata } from "next";
import { getCompany } from "@/features/company";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ShippingLabel } from "@/components/admin/shipping-label";
import { assertCan } from "@/features/auth/session";
import { getOrderDetail } from "@/features/orders/queries";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Shipping label", robots: { index: false } };

/** 100 × 150 mm shipping label (standard courier size), editable before print. Print, or "Save as PDF" to download. */
async function Label({ params }: { params: PageProps<"/admin/orders/[id]/label">["params"] }) {
  const company = await getCompany();
  const { id } = await params;
  if (!isSupabaseConfigured) notFound();
  try {
    await assertCan("orders", "view");
  } catch {
    notFound();
  }
  const o = await getOrderDetail(id, { staff: true });
  if (!o) notFound();
  const a = (o.shipping_address ?? {}) as Record<string, string | null | undefined>;
  const s = (v: string | null | undefined) => (v ?? "").toString();
  const shipment = [...o.shipments].sort((x, y) => y.created_at.localeCompare(x.created_at))[0];

  return (
    <main className="label-page bg-neutral-200 py-6 print:bg-white print:py-0">
      <style>{`@page { size: 100mm 150mm; margin: 0 } @media print { body { margin: 0 } .no-print { display: none !important } }`}</style>
      <ShippingLabel
        orderId={o.id}
        orderNumber={o.order_number}
        placedAt={formatDateTime(new Date(o.placed_at))}
        address={{
          name: s(a.full_name ?? o.customer_name),
          phone: s(a.phone ?? o.customer_phone),
          line1: s(a.line1),
          line2: s(a.line2),
          landmark: s(a.landmark),
          city: s(a.city),
          state: s(a.state),
          pin: s(a.postal_code),
        }}
        paid={o.payment_status === "paid"}
        grandTotal={o.grand_total}
        courier={s(shipment?.carrier)}
        tracking={s(shipment?.tracking_number)}
        items={o.order_items.map((i) => ({
          id: i.id,
          text: `${i.quantity} × ${i.product_name}${i.variant_name && i.variant_name !== "Default" ? ` (${i.variant_name})` : ""}`,
        }))}
        units={o.order_items.reduce((n, i) => n + i.quantity, 0)}
        from={[company.name || "KING DAY", company.address, [company.phone || company.whatsappDisplay, company.email].filter(Boolean).join(" · ")].filter(Boolean).join("\n")}
      />
    </main>
  );
}

export default function LabelPage(props: PageProps<"/admin/orders/[id]/label">) {
  return (
    <Suspense fallback={null}>
      <Label params={props.params} />
    </Suspense>
  );
}
