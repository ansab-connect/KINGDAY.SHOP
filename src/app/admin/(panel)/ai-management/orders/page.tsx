import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { AiSettingsForm } from "@/components/admin/wa/settings-form";
import { WaOrderActions } from "@/components/admin/wa/wa-orders";
import type { WaOrder } from "@/features/wa/orders";
import { getAiSettings } from "@/features/wa/queries";
import { formatPaise } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "WhatsApp Orders" };

const STATUS: Record<WaOrder["status"], { label: string; cls: string }> = {
  details: { label: "Waiting for address", cls: "bg-muted text-deep" },
  payment: { label: "QR sent – not paid yet", cls: "bg-amber-100 text-amber-800" },
  verify: { label: "Screenshot received – CHECK", cls: "bg-red-100 text-red-700" },
  paid: { label: "Paid ✓", cls: "bg-green-100 text-green-800" },
  cancelled: { label: "Cancelled", cls: "bg-muted text-muted-foreground" },
};

async function Content() {
  const admin = createAdminClient();
  const [s, { data }] = await Promise.all([getAiSettings(), admin.from("wa_orders").select("*").order("created_at", { ascending: false }).limit(200)]);
  const orders = (data ?? []) as WaOrder[];
  const toCheck = orders.filter((o) => o.status === "verify").length;
  return (
    <>
      <PageHeader title="WhatsApp Orders" description={`Small items ordered through the AI and paid by UPI QR. ${toCheck ? `${toCheck} payment(s) waiting for your check.` : "No payments waiting."}`} />
      <div className="overflow-x-auto rounded-xl border bg-white">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="p-3">Order</th>
              <th className="p-3">Customer</th>
              <th className="p-3">Product</th>
              <th className="p-3">Total</th>
              <th className="p-3">Status</th>
              <th className="p-3">Action</th>
            </tr>
          </thead>
          <tbody>
            {orders.length ? (
              orders.map((o) => (
                <tr key={o.id} className="border-t align-top">
                  <td className="p-3 font-semibold">
                    {o.order_number}
                    <div className="text-xs font-normal text-muted-foreground">{new Date(o.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })}</div>
                  </td>
                  <td className="p-3">
                    <Link className="font-medium text-royal hover:underline" href={`/admin/ai-management/inbox/${o.contact_id}`}>{o.customer_name ?? "Customer"}</Link>
                    <div className="text-xs">+{o.phone}</div>
                    {o.address ? <div className="max-w-xs text-xs text-muted-foreground">{o.address} {o.pincode ? `– ${o.pincode}` : ""}</div> : null}
                  </td>
                  <td className="p-3">{o.product_name} × {o.quantity}</td>
                  <td className="p-3 font-semibold">{formatPaise(o.total)}</td>
                  <td className="p-3"><span className={`rounded-full px-2 py-1 text-xs font-semibold ${STATUS[o.status].cls}`}>{STATUS[o.status].label}</span></td>
                  <td className="p-3"><WaOrderActions id={o.id} status={o.status} /></td>
                </tr>
              ))
            ) : (
              <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No WhatsApp orders yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-6">
        <AiSettingsForm initial={s} part="orders" />
      </div>
    </>
  );
}

export default function Page() {
  return (
    <StaffOnly module="whatsapp">
      <Content />
    </StaffOnly>
  );
}
