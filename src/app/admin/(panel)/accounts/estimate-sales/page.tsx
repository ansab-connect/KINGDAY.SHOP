import type { Metadata } from "next";
import Link from "next/link";
import { BfPage, DataTable, day, Panel, param, Stats, type SP } from "@/components/best-fit/ui";
import { monthRange } from "@/features/orders/gst-returns";
import { formatPaise } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Estimation Sales" };

type Order = { id: string; order_number: string; customer_name: string; grand_total: number; status: string; payment_status: string | null; placed_at: string; gst_details: unknown; gst_invoice: boolean | null };

/**
 * Estimation → Sales: orders billed only with the KING DAY customer estimate (no GST bill).
 * An order leaves this list the moment it gets an issued GST tax invoice (or had an earlier GST bill).
 */
async function Content({ searchParams }: SP) {
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(param(sp, "month")) ? param(sp, "month") : new Date().toISOString().slice(0, 7);
  const { from, to } = monthRange(month);
  const supabase = await createClient();
  const [{ data, error }, issued, cut] = await Promise.all([
    supabase
      .from("orders")
      .select("id, order_number, customer_name, grand_total, status, payment_status, placed_at, gst_details, gst_invoice")
      .neq("status", "cancelled")
      .gte("placed_at", `${from}T00:00:00+05:30`)
      .lt("placed_at", `${to}T00:00:00+05:30`)
      .order("placed_at", { ascending: false })
      .limit(2000),
    supabase.from("gst_invoices").select("order_id").eq("status", "issued").not("order_id", "is", null).limit(20000),
    supabase.from("store_settings").select("value").eq("key", "tax.gst_invoice_cutover").maybeSingle(),
  ]);
  const gstOrders = new Set(((issued.data ?? []) as { order_id: string }[]).map((r) => r.order_id));
  const cutover = typeof (cut.data as { value?: unknown } | null)?.value === "string" ? String((cut.data as { value: string }).value) : null;
  const rows = ((data ?? []) as Order[]).filter(
    (o) => !gstOrders.has(o.id) && !o.gst_details && !(o.gst_invoice && (!cutover || o.placed_at < cutover)),
  );
  const total = rows.reduce((s, o) => s + Number(o.grand_total), 0);

  return (
    <>
      <form className="flex gap-2">
        <input type="month" name="month" defaultValue={month} aria-label="Month" className="h-10 rounded-lg border bg-card px-3 text-sm" />
        <button type="submit" className="h-10 rounded-lg border bg-white px-4 text-sm font-semibold text-deep">Show</button>
      </form>
      {error ? <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">Couldn&apos;t load orders.</p> : null}
      <Stats items={[{ label: "Estimate-only orders", value: rows.length }, { label: "Sales value", value: formatPaise(total) }]} />
      <Panel title="Orders billed with the KING DAY estimate" description="No GST bill on these orders. To bill one with GST, open it and make a GST tax invoice; it then moves to GST Sales.">
        <DataTable
          rows={rows}
          empty="No estimate-only orders this month."
          cols={[
            { key: "n", label: "Order", render: (o) => <><Link href={`/admin/orders/${o.id}`} className="font-mono font-semibold text-royal">{o.order_number}</Link><p className="text-xs text-muted-foreground">{day(o.placed_at)}</p></> },
            { key: "c", label: "Customer", render: (o) => o.customer_name },
            { key: "s", label: "Status", render: (o) => <span className="text-sm">{o.status.replace(/_/g, " ")}{o.payment_status ? <span className="block text-xs text-muted-foreground">{o.payment_status.replace(/_/g, " ")}</span> : null}</span> },
            { key: "t", label: "Total", render: (o) => <b>{formatPaise(Number(o.grand_total))}</b> },
            { key: "a", label: "", render: (o) => <span className="flex flex-wrap gap-2"><a href={`/order-invoice/${o.id}`} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-royal">Estimate PDF</a><Link href={`/admin/orders/${o.id}#gst`} className="text-xs font-semibold text-deep">Make GST bill</Link></span> },
          ]}
        />
      </Panel>
    </>
  );
}

export default function EstimateSalesPage(props: SP) {
  return (
    <BfPage title="Estimation Sales" description="Sales billed with the KING DAY customer estimate (no GST). Never part of GST Returns." module="orders">
      <Content {...props} />
    </BfPage>
  );
}
