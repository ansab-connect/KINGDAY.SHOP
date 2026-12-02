import type { Metadata } from "next";
import Link from "next/link";
import { BfPage, DataTable, day, Panel, param, Stats, Tabs, type SP } from "@/components/best-fit/ui";
import { getGstPurchaseRegister, getStockFor } from "@/features/purchases/queries";
import { purchaseReport } from "@/features/purchases/register";
import { formatPaise } from "@/lib/format";

export const metadata: Metadata = { title: "GST Purchase Register" };

const VIEWS = [
  { key: "invoice", label: "Invoice-wise" },
  { key: "product", label: "Product-wise & stock" },
  { key: "reports", label: "Input GST reports" },
];
const ymd = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
const monthName = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

async function Content({ searchParams }: SP) {
  const sp = await searchParams;
  const view = VIEWS.some((v) => v.key === param(sp, "view")) ? param(sp, "view") : "invoice";
  const f = { from: ymd(param(sp, "from")), to: ymd(param(sp, "to")), supplier: param(sp, "supplier").slice(0, 80), product: param(sp, "product").slice(0, 80), q: param(sp, "q").slice(0, 80) };
  const lines = await getGstPurchaseRegister(f);
  const keep = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]);
  const href = (v: string) => `?${new URLSearchParams({ ...Object.fromEntries(keep), view: v }).toString()}`;
  if (lines === null) {
    return <p role="alert" className="rounded-xl bg-warning-soft p-3 text-sm text-warning">The GST Purchase Register needs database update 0057.</p>;
  }
  const r = purchaseReport(lines);
  const stock = view === "product" ? await getStockFor(r.byProduct.map((p) => p.variant_id).filter((v): v is string => Boolean(v))) : new Map();

  return (
    <>
      <Tabs current={view} tabs={VIEWS.map((v) => ({ ...v, href: href(v.key) }))} />
      <form className="grid gap-2 rounded-2xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-6" role="search">
        <input type="hidden" name="view" value={view} />
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">From<input type="date" name="from" defaultValue={f.from} className="h-9 rounded-lg border bg-white px-2 text-sm text-deep" /></label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">To<input type="date" name="to" defaultValue={f.to} className="h-9 rounded-lg border bg-white px-2 text-sm text-deep" /></label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Supplier<input name="supplier" defaultValue={f.supplier} placeholder="Any" className="h-9 rounded-lg border bg-white px-2 text-sm text-deep" /></label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Product<input name="product" defaultValue={f.product} placeholder="Name or SKU" className="h-9 rounded-lg border bg-white px-2 text-sm text-deep" /></label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">Search<input type="search" name="q" defaultValue={f.q} placeholder="Invoice no., HSN…" className="h-9 rounded-lg border bg-white px-2 text-sm text-deep" /></label>
        <div className="flex items-end gap-2">
          <button type="submit" className="h-9 rounded-lg bg-royal px-4 text-sm font-semibold text-white">Show</button>
          {keep.toString() ? <Link href={`?view=${view}`} className="text-sm text-royal">Clear</Link> : null}
        </div>
      </form>

      <Stats
        items={[
          { label: "GST purchase invoices", value: r.totals.invoices },
          { label: "Taxable purchase value", value: formatPaise(r.totals.taxable) },
          { label: "Total input GST", value: formatPaise(r.totals.inputGst), hint: `CGST ${formatPaise(r.totals.cgst)} · SGST ${formatPaise(r.totals.sgst)} · IGST ${formatPaise(r.totals.igst)}` },
          { label: "Total GST purchases", value: formatPaise(r.totals.invoiceValue), hint: "Invoice totals, each invoice once" },
        ]}
      />

      {view === "invoice" ? (
        <Panel title={`${lines.length} product lines`} description="Only products on received GST purchase invoices. Drafts, cancelled invoices, estimation purchases and earlier bills are never included.">
          <DataTable
            rowKey="k"
            rows={lines.map((l, i) => ({ ...l, k: `${l.bill_id}-${i}` }))}
            empty="No GST purchases for these filters."
            cols={[
              { key: "inv", label: "Invoice", render: (l) => <><Link href={`/admin/purchases/${l.bill_id}`} className="font-mono font-semibold text-royal">{l.invoice_no || l.bill_number}</Link><p className="text-xs text-muted-foreground">{day(l.date)}</p></> },
              { key: "sup", label: "Supplier", render: (l) => <>{l.supplier}{l.supplier_gstin ? <p className="font-mono text-xs text-muted-foreground">{l.supplier_gstin}</p> : null}</> },
              { key: "prod", label: "Product", render: (l) => <>{l.product}{l.sku || l.hsn ? <p className="text-xs text-muted-foreground">{[l.sku, l.hsn && `HSN ${l.hsn}`].filter(Boolean).join(" · ")}</p> : null}</> },
              { key: "qty", label: "Qty", render: (l) => l.qty },
              { key: "rate", label: "Rate", render: (l) => <>{formatPaise(l.rate)}{l.discount ? <p className="text-xs text-muted-foreground">− {formatPaise(l.discount)}</p> : null}</> },
              { key: "tax", label: "Taxable", render: (l) => formatPaise(l.taxable) },
              { key: "gr", label: "GST", render: (l) => <>{l.gst_rate}%<p className="text-xs text-muted-foreground">{l.tax_type === "inter" ? `IGST ${formatPaise(l.igst)}` : `C ${formatPaise(l.cgst)} · S ${formatPaise(l.sgst)}`}</p></> },
              { key: "ga", label: "GST amount", render: (l) => formatPaise(l.gst) },
              { key: "tot", label: "Invoice total", render: (l) => <b>{formatPaise(l.invoice_total)}</b> },
              { key: "pdf", label: "", render: (l) => <a href={`/admin/purchase-invoices/${l.bill_id}`} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-royal">PDF</a> },
            ]}
          />
        </Panel>
      ) : null}

      {view === "product" ? (
        <Panel title="Products bought on GST invoices" description="GST-purchased quantity next to current stock and purchases from all sources (GST, estimation and earlier bills), so you can see exactly what came in on GST invoices.">
          <DataTable
            rowKey="key"
            rows={r.byProduct}
            empty="No GST purchases for these filters."
            cols={[
              { key: "p", label: "Product", render: (p) => <>{p.product_id ? <Link href={`/admin/products/${p.product_id}`} className="font-semibold text-royal">{p.product}</Link> : <span className="font-semibold">{p.product}</span>}{p.sku ? <p className="font-mono text-xs text-muted-foreground">{p.sku}</p> : <p className="text-xs text-muted-foreground">Not linked to a product (no stock)</p>}</> },
              { key: "q", label: "GST qty purchased", render: (p) => <b>{p.qty}</b> },
              { key: "pq", label: "Earlier GST qty", render: (p) => p.previousQty },
              { key: "s", label: "Current stock", render: (p) => (p.variant_id ? (stock.get(p.variant_id)?.on_hand ?? "—") : "—") },
              { key: "o", label: "Other sources", render: (p) => { const all = p.variant_id ? stock.get(p.variant_id)?.purchased_all : undefined; return all == null ? "—" : Math.max(0, all - p.qty); } },
              { key: "lr", label: "Latest rate", render: (p) => <>{formatPaise(p.latestRate)}<p className="text-xs text-muted-foreground">{day(p.latestDate)}</p></> },
              { key: "pr", label: "Previous rate", render: (p) => (p.previousRate == null ? "—" : formatPaise(p.previousRate)) },
              { key: "sup", label: "Suppliers", render: (p) => p.suppliers.join(", ") },
              { key: "t", label: "Taxable / GST", render: (p) => <>{formatPaise(p.taxable)}<p className="text-xs text-muted-foreground">GST {formatPaise(p.gst)}</p></> },
            ]}
          />
        </Panel>
      ) : null}

      {view === "reports" ? (
        <>
          <Panel title="Total input GST" description="Total input GST = CGST + SGST + IGST, from received GST purchase invoices only (each invoice counted once). Kept apart from sales GST. Input tax credit is never assumed: mark each invoice after review on its page.">
            <dl className="grid gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
              {[
                ["Taxable value", r.totals.taxable],
                ["Input CGST", r.totals.cgst],
                ["Input SGST", r.totals.sgst],
                ["Input IGST", r.totals.igst],
                ["Total input GST", r.totals.inputGst],
                ["Total GST purchases", r.totals.invoiceValue],
              ].map(([k, v]) => (
                <div key={k as string} className="rounded-xl border bg-white p-3"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="font-heading text-lg font-bold text-deep">{formatPaise(v as number)}</dd></div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-muted-foreground">ITC review: <b className="text-success">{formatPaise(r.totals.itcEligible)}</b> marked eligible · <b className="text-warning">{formatPaise(r.totals.itcUnreviewed)}</b> not reviewed yet · the rest marked not eligible.</p>
          </Panel>
          <Panel title="Monthly GST purchase summary">
            <DataTable rowKey="key" rows={r.byMonth} empty="No GST purchases yet." cols={[
              { key: "m", label: "Month", render: (m) => monthName(m.key) },
              { key: "i", label: "Invoices", render: (m) => m.invoiceCount },
              { key: "t", label: "Taxable", render: (m) => formatPaise(m.taxable) },
              { key: "c", label: "CGST", render: (m) => formatPaise(m.cgst) },
              { key: "s", label: "SGST", render: (m) => formatPaise(m.sgst) },
              { key: "g", label: "IGST", render: (m) => formatPaise(m.igst) },
              { key: "ig", label: "Input GST", render: (m) => <b>{formatPaise(m.gst)}</b> },
            ]} />
          </Panel>
          <Panel title="Supplier-wise purchases">
            <DataTable rowKey="key" rows={r.bySupplier} empty="No GST purchases yet." cols={[
              { key: "s", label: "Supplier", render: (s) => <Link href={`?${new URLSearchParams({ view: "invoice", supplier: s.key }).toString()}`} className="font-semibold text-royal">{s.key}</Link> },
              { key: "i", label: "Invoices", render: (s) => s.invoiceCount },
              { key: "q", label: "Units", render: (s) => s.qty },
              { key: "t", label: "Taxable", render: (s) => formatPaise(s.taxable) },
              { key: "g", label: "Input GST", render: (s) => formatPaise(s.gst) },
              { key: "v", label: "Total", render: (s) => <b>{formatPaise(s.total)}</b> },
            ]} />
          </Panel>
          <Panel title="Product-wise purchases">
            <DataTable rowKey="key" rows={r.byProduct} empty="No GST purchases yet." cols={[
              { key: "p", label: "Product", render: (p) => <>{p.product}{p.sku ? <p className="font-mono text-xs text-muted-foreground">{p.sku}</p> : null}</> },
              { key: "q", label: "Units", render: (p) => p.qty },
              { key: "i", label: "Invoices", render: (p) => p.invoiceCount },
              { key: "t", label: "Taxable", render: (p) => formatPaise(p.taxable) },
              { key: "g", label: "Input GST", render: (p) => formatPaise(p.gst) },
              { key: "v", label: "Total", render: (p) => <b>{formatPaise(p.total)}</b> },
            ]} />
          </Panel>
        </>
      ) : null}
    </>
  );
}

export default function GstPurchaseRegisterPage(props: SP) {
  return (
    <BfPage
      title="GST Purchase Register"
      description="Products on received GST purchase invoices: register, stock status and input GST."
      module="accounts"
      actions={<Link href="/admin/purchases/gst" className="inline-flex h-10 items-center rounded-lg border bg-white px-4 text-sm font-semibold text-deep">GST purchases</Link>}
    >
      <Content {...props} />
    </BfPage>
  );
}
