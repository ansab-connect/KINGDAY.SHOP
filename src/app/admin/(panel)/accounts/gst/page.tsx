import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { BfPage, DataTable, Panel, Stats, rupees, type SP } from "@/components/best-fit/ui";
import { getGstBills } from "@/features/orders/gst-returns";

export const metadata: Metadata = { title: "GST Returns" };

const FILES: [string, string, string][] = [
  ["register", "Bill register", "All GST bills of the month (for your CA)"],
  ["b2b", "GSTR-1: B2B", "Bills to buyers with a GSTIN"],
  ["b2cs", "GSTR-1: B2C small", "Bills to customers without GSTIN"],
  ["b2cl", "GSTR-1: B2C large", "Other-state bills above ₹1 lakh"],
  ["hsn", "GSTR-1: HSN summary", "Totals by HSN code and rate"],
  ["docs", "GSTR-1: Documents", "Invoice number range"],
  ["3b", "GSTR-3B summary", "Tax to pay (3.1, 3.2)"],
];

async function Content({ searchParams }: SP) {
  const sp = await searchParams;
  const now = new Date();
  const month = typeof sp.month === "string" && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : now.toISOString().slice(0, 7);
  const bills = await getGstBills(month);
  const t = (k: "value" | "taxable" | "cgst" | "sgst" | "igst") => bills.reduce((n, b) => n + b[k], 0);
  const missingHsn = bills.filter((b) => b.lines.some((l) => !l.hsn)).length;
  const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7));

  return (
    <>
      <form className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Month</span>
          <select name="month" defaultValue={month} className="h-10 rounded-lg border bg-white px-3">
            {months.map((m) => <option key={m} value={m}>{new Date(`${m}-01T00:00:00Z`).toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" })}</option>)}
          </select>
        </label>
        <button className="h-10 rounded-lg bg-royal px-5 text-sm font-semibold text-white">Show</button>
      </form>
      <Stats items={[
        { label: "GST bills", value: String(bills.length) },
        { label: "Bill value", value: rupees(t("value")) },
        { label: "Taxable value", value: rupees(t("taxable")) },
        { label: "CGST + SGST", value: rupees(t("cgst") + t("sgst")) },
        { label: "IGST", value: rupees(t("igst")) },
        { label: "Total GST", value: rupees(t("cgst") + t("sgst") + t("igst")) },
      ]} />
      {missingHsn ? <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">{missingHsn} bill(s) have an item without an HSN code. Add it on the order page before filing.</p> : null}
      <Panel title="Download for filing" description="CSV files in the GST offline-tool layout. GSTR-2B (your purchases) comes from the GST portal itself.">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {FILES.map(([kind, label, hint]) => (
            <a key={kind} href={`/admin/export/gst?month=${month}&kind=${kind}`} className="flex items-center gap-3 rounded-xl border bg-white p-3 hover:border-royal">
              <Download aria-hidden className="size-5 shrink-0 text-royal" />
              <span><span className="block text-sm font-semibold text-deep">{label}</span><span className="block text-xs text-muted-foreground">{hint}</span></span>
            </a>
          ))}
        </div>
      </Panel>
      <Panel title={`${bills.length} GST bill(s)`} description="Made from the GST tax bill box on each order (Save). Cancelled orders are left out.">
        <DataTable rows={bills as unknown as Record<string, unknown>[]} rowKey="orderId" empty="No GST bills this month." cols={[
          { key: "n", label: "Invoice", render: (r) => { const b = r as unknown as (typeof bills)[number]; return <><a href={`/order-invoice/${b.orderId}?gst=1`} target="_blank" rel="noopener noreferrer" className="font-mono font-semibold text-royal">{b.invoiceNo}</a><p className="text-xs text-muted-foreground">{b.invoiceDate}</p></>; } },
          { key: "o", label: "Order", render: (r) => { const b = r as unknown as (typeof bills)[number]; return <Link href={`/admin/orders/${b.orderId}`} className="font-mono text-xs text-royal">{b.orderNumber}</Link>; } },
          { key: "b", label: "Buyer", render: (r) => { const b = r as unknown as (typeof bills)[number]; return <>{b.buyer}{b.buyerGstin ? <p className="font-mono text-xs">{b.buyerGstin}</p> : null}<p className="text-xs text-muted-foreground">{b.pos}</p></>; } },
          { key: "v", label: "Value", render: (r) => { const b = r as unknown as (typeof bills)[number]; return <>{rupees(b.value)}{b.estimate > b.value ? <p className="text-xs text-warning">Order {rupees(b.estimate)} · discount {rupees(b.estimate - b.value)}</p> : null}</>; } },
          { key: "t", label: "Taxable", render: (r) => rupees((r as unknown as (typeof bills)[number]).taxable) },
          { key: "g", label: "GST", render: (r) => { const b = r as unknown as (typeof bills)[number]; return b.intra ? `${rupees(b.cgst)} + ${rupees(b.sgst)}` : `IGST ${rupees(b.igst)}`; } },
          { key: "e", label: "", render: (r) => <Link href={`/admin/orders/${(r as unknown as (typeof bills)[number]).orderId}#gst`} className="inline-flex h-9 items-center rounded-lg border border-royal px-4 text-sm font-semibold text-royal hover:bg-royal-50">Edit</Link> },
        ]} />
      </Panel>
    </>
  );
}

export default function Page(props: SP) {
  return <BfPage title="GST Returns" description="GST bills per month, totals, and the files for GSTR-1 and GSTR-3B." module="accounts"><Content {...props} /></BfPage>;
}
