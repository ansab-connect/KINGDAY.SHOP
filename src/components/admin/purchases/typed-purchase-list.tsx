import Link from "next/link";
import { ClipboardList, IndianRupee, Plus, Receipt, Search } from "lucide-react";
import { ClickableRow } from "@/components/admin/clickable-row";
import { PageHeader } from "@/components/admin/page-header";
import { StatCard } from "@/components/admin/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listTypedPurchases } from "@/features/purchases/queries";
import { formatDate, formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";

const TABS = [
  { key: "received", label: "Received" },
  { key: "draft", label: "Drafts" },
  { key: "cancelled", label: "Cancelled" },
] as const;

const COPY = {
  gst: { title: "GST Purchases", text: "Supplier GST tax invoices. Only received invoices add stock and appear in the GST Purchase Register and input GST reports.", add: "New GST purchase", base: "/admin/purchases/gst" },
  estimate: { title: "Estimation Purchases", text: "Purchases on estimate bills (no GST). They never reach GST reports. Stock is added only when one is marked received.", add: "New estimation purchase", base: "/admin/purchases/estimate" },
} as const;

/** GST → Purchases and Estimation → Purchases (same layout, separate records). */
export async function TypedPurchaseList({ kind, sp }: { kind: "gst" | "estimate"; sp: Record<string, string | string[] | undefined> }) {
  const one = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const tab = TABS.some((t) => t.key === one("status")) ? one("status") : "received";
  const month = /^\d{4}-\d{2}$/.test(one("month")) ? one("month") : "";
  const q = one("q").slice(0, 60);
  const rows = await listTypedPurchases(kind, { status: tab, month, q });
  const c = COPY[kind];
  const list = rows ?? [];
  const sum = (k: "subtotal_paise" | "tax_paise" | "total_paise") => list.reduce((s, b) => s + b[k], 0);
  const due = list.reduce((s, b) => s + Math.max(0, b.total_paise - b.paid_paise), 0);
  const qs = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ status: tab, ...(month ? { month } : {}), ...(q ? { q } : {}), ...patch });
    return `${c.base}?${p.toString()}`;
  };

  return (
    <>
      <PageHeader
        title={c.title}
        description={c.text}
        actions={
          <>
            {kind === "gst" ? (
              <Button asChild variant="outline">
                <Link href="/admin/accounts/gst-purchases"><Receipt aria-hidden /> Purchase Register</Link>
              </Button>
            ) : null}
            {kind === "gst" ? (
              <Button asChild variant="outline">
                <Link href="/admin/purchases/gst-stock"><Receipt aria-hidden /> GST Stock</Link>
              </Button>
            ) : null}
            <Button asChild>
              <Link href={`/admin/purchases/new?type=${kind}`}><Plus aria-hidden /> {c.add}</Link>
            </Button>
          </>
        }
      />
      {rows === null ? <p role="alert" className="mb-4 rounded-xl bg-warning-soft p-3 text-sm text-warning">This section needs database update 0057. Until then, purchases are entered on the Purchases page as before.</p> : null}

      <nav aria-label="Status" className="mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link key={t.key} href={qs({ status: t.key })} aria-current={tab === t.key ? "page" : undefined} className={cn("inline-flex h-9 items-center rounded-full border px-4 text-sm font-semibold", tab === t.key ? "border-royal bg-royal text-white" : "bg-white text-deep hover:bg-muted")}>
            {t.label}
          </Link>
        ))}
      </nav>

      <div className={cn("mb-4 grid gap-3", kind === "gst" ? "sm:grid-cols-4" : "sm:grid-cols-3")}>
        <StatCard label={tab === "received" ? "Invoices" : tab === "draft" ? "Drafts" : "Cancelled"} value={String(list.length)} icon={ClipboardList} />
        <StatCard label={kind === "gst" ? "Taxable value" : "Purchase value"} value={formatPaise(sum("subtotal_paise"))} icon={IndianRupee} tone="gold" />
        {kind === "gst" ? <StatCard label="GST on these" value={formatPaise(sum("tax_paise"))} icon={Receipt} /> : null}
        <StatCard label="Still to pay" value={formatPaise(due)} icon={IndianRupee} tone={due ? "warning" : "neutral"} />
      </div>

      <form action={c.base} className="mb-4 flex flex-col gap-2 sm:flex-row" role="search">
        <input type="hidden" name="status" value={tab} />
        <input type="month" name="month" defaultValue={month} aria-label="Month" className="h-10 rounded-lg border bg-card px-3 text-sm" />
        <div className="relative sm:w-80">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <input name="q" type="search" defaultValue={q} aria-label="Search" placeholder={kind === "gst" ? "Supplier, GSTIN or invoice no." : "Supplier or bill no."} className="h-10 w-full rounded-lg border bg-card pr-3 pl-9 text-sm" />
        </div>
        <Button type="submit" variant="outline">Show</Button>
        {month || q ? <Link href={`${c.base}?status=${tab}`} className="self-center text-sm text-royal">Clear</Link> : null}
      </form>

      <Card className="py-0">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead className="hidden sm:table-cell">{kind === "gst" ? "Invoice no." : "Bill no."}</TableHead>
                <TableHead className="hidden md:table-cell">Items</TableHead>
                {kind === "gst" ? <TableHead className="hidden text-right md:table-cell">GST</TableHead> : null}
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.length ? (
                list.map((b) => (
                  <ClickableRow key={b.id} href={`/admin/purchases/${b.id}`}>
                    <TableCell className="whitespace-nowrap">{formatDate(new Date(b.bill_date))}</TableCell>
                    <TableCell>
                      <span className="font-medium text-deep">{b.supplier_name}</span>
                      <span className="block text-xs text-muted-foreground">{b.bill_number}{kind === "gst" && b.tax_type ? ` · ${b.tax_type === "inter" ? "IGST" : "CGST+SGST"}` : ""}</span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{b.supplier_bill_no ?? "—"}</TableCell>
                    <TableCell className="hidden md:table-cell">{b.item_count}</TableCell>
                    {kind === "gst" ? <TableCell className="hidden text-right tabular md:table-cell">{formatPaise(b.tax_paise)}</TableCell> : null}
                    <TableCell className="text-right font-semibold tabular">{formatPaise(b.total_paise)}</TableCell>
                  </ClickableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                    Nothing here yet. Press <strong>{c.add}</strong>.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}
