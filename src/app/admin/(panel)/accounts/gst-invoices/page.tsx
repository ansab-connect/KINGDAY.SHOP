import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { BfPage, DataTable, Panel, Tabs, day, param, type SP } from "@/components/best-fit/ui";
import { NewDirectGstBillButton } from "@/components/admin/billing/gst-invoice-buttons";
import { canManageGst } from "@/features/billing/gst-invoice-data";
import { formatPaise } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "GST Sales Bills" };

type Row = {
  id: string; order_id: string | null; status: string; invoice_number: string | null; invoice_date: string | null; created_at: string;
  buyer: { name?: string; gstin?: string } | null; taxable_total: number; cgst_total: number; sgst_total: number; igst_total: number; grand_total: number;
  orders: { order_number: string } | null;
};
const TABS = [
  { key: "issued", label: "Issued" },
  { key: "draft", label: "Drafts" },
  { key: "cancelled", label: "Cancelled" },
];

async function Content({ searchParams }: SP) {
  const sp = await searchParams;
  const tab = TABS.some((t) => t.key === param(sp, "tab")) ? param(sp, "tab") : "issued";
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("gst_invoices")
    .select("id, order_id, status, invoice_number, invoice_date, created_at, buyer, taxable_total, cgst_total, sgst_total, igst_total, grand_total, orders(order_number)")
    .eq("status", tab)
    .order(tab === "issued" ? "invoice_number" : "created_at", { ascending: false })
    .limit(500);
  const rows = (data ?? []) as unknown as Row[];
  return (
    <>
      <Tabs current={tab} tabs={TABS.map((t) => ({ ...t, href: `?tab=${t.key}` }))} />
      {error ? (
        <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">GST invoices need database update 0056. Until it is applied, GST bills are made on each order page as before.</p>
      ) : null}
      <Panel title={`${rows.length} invoices`} description="Make one with “New GST bill” (counter / phone sale) or from an order page (Orders → open an order → GST tax invoice). Only issued invoices count in GST Returns; drafts and cancelled ones never do.">
        <DataTable
          rows={rows}
          empty={tab === "draft" ? "No drafts." : "No invoices yet."}
          cols={[
            { key: "n", label: "Invoice", render: (r) => <><Link href={`/admin/accounts/gst-invoices/${r.id}`} className="font-mono font-semibold text-royal">{r.invoice_number ?? "Draft · open"}</Link><p className="text-xs text-muted-foreground">{r.invoice_date ? day(r.invoice_date) : `Created ${day(r.created_at)}`}</p></> },
            { key: "o", label: "Order", render: (r) => (r.order_id ? <Link href={`/admin/orders/${r.order_id}#gst`} className="font-mono text-xs text-royal">{r.orders?.order_number}</Link> : <span className="text-xs text-muted-foreground">Direct bill</span>) },
            { key: "b", label: "Buyer", render: (r) => <>{r.buyer?.name}{r.buyer?.gstin ? <p className="text-xs text-muted-foreground">{r.buyer.gstin}</p> : null}</> },
            { key: "t", label: "Taxable", render: (r) => formatPaise(r.taxable_total) },
            { key: "g", label: "GST", render: (r) => formatPaise(r.cgst_total + r.sgst_total + r.igst_total) },
            { key: "v", label: "Total", render: (r) => <b>{formatPaise(r.grand_total)}</b> },
            { key: "p", label: "", render: (r) => <a href={`/admin/gst-invoices/${r.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold text-royal">PDF</a> },
            { key: "e", label: "", render: (r) => <Link href={`/admin/accounts/gst-invoices/${r.id}`} className="inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold text-deep">Edit</Link> },
          ]}
        />
      </Panel>
    </>
  );
}

async function NewBill() {
  return (await canManageGst()) ? <NewDirectGstBillButton /> : null;
}

export default function GstInvoicesPage(props: SP) {
  return (
    <BfPage title="GST Sales Bills" description="MOTHERBITS TECHNOLOGIES LLP tax invoices (MBT KD numbers). Admin / Accounts only, never shown to customers." module="accounts" actions={<><Suspense fallback={null}><NewBill /></Suspense><Link href="/admin/accounts/gst" className="inline-flex h-10 items-center rounded-lg border bg-white px-4 text-sm font-semibold text-deep">GST Returns</Link></>}>
      <Content {...props} />
    </BfPage>
  );
}
