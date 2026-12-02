import type { Metadata } from "next";
import { CalendarDays, IndianRupee, Receipt } from "lucide-react";
import { DeleteExpenseButton, ExpenseForm } from "@/components/admin/expenses/expense-form";
import { PageHeader } from "@/components/admin/page-header";
import { PreviewNotice } from "@/components/admin/preview-notice";
import { StaffOnly } from "@/components/admin/staff-only";
import { StatCard } from "@/components/admin/stat-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { can, getCurrentUser } from "@/features/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { formatDate, formatPaise } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Expenses" };

type Expense = { id: string; expense_date: string; category: string; amount_paise: number; payment_mode: string; paid_to: string | null; note: string | null; receipt_path: string | null; bill_type?: string; invoice_no?: string | null; supplier_gstin?: string | null; gst_paise?: number; gst_rate?: number };
const TYPE_COPY = {
  gst: { title: "GST Expenses", text: "Expenses with a GST bill (GSTIN and invoice number). The GST inside each bill is shown separately." },
  estimate: { title: "Estimation Expenses", text: "Expenses on estimate bills or without a GST bill." },
  all: { title: "All Expenses", text: "Shop running costs: rent, electricity, transport and more. Totals by month and category." },
} as const;
const MODE: Record<string, string> = { cash: "Cash", upi: "UPI", bank: "Bank", card: "Card", other: "Other" };

async function ExpensesContent({ searchParams }: { searchParams: PageProps<"/admin/expenses">["searchParams"] }) {
  const params = await searchParams;
  const month = typeof params.month === "string" && /^\d{4}-\d{2}$/.test(params.month) ? params.month : new Date().toISOString().slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const end = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const me = await getCurrentUser();
  const billType = params.type === "gst" || params.type === "estimate" ? params.type : undefined;
  const copy = TYPE_COPY[billType ?? "all"];
  let typedMissing = false;

  let rows: Expense[] = [];
  let receipts = new Map<string, string>();
  if (isSupabaseConfigured) {
    const supabase = await createClient();
    const base = "id, expense_date, category, amount_paise, payment_mode, paid_to, note, receipt_path";
    const run = (cols: string, typed: boolean) => {
      let q = supabase.from("expenses").select(cols).gte("expense_date", `${month}-01`).lt("expense_date", end);
      if (typed && billType) q = q.eq("bill_type", billType);
      return q.order("expense_date", { ascending: false }).order("created_at", { ascending: false }).limit(1000);
    };
    let res = await run(`${base}, bill_type, invoice_no, supplier_gstin, gst_paise, gst_rate`, true);
    if (res.error) {
      typedMissing = true; // before database update 0057
      res = billType ? { data: [], error: null } as unknown as typeof res : await run(base, false);
    }
    rows = ((res.data ?? []) as unknown as Expense[]).map((e) => ({ ...e, amount_paise: Number(e.amount_paise), gst_paise: Number(e.gst_paise ?? 0) }));
    const paths = rows.map((r) => r.receipt_path).filter((p): p is string => Boolean(p));
    if (paths.length) {
      const { data: signed } = await supabase.storage.from("business-docs").createSignedUrls(paths, 60 * 30);
      receipts = new Map((signed ?? []).filter((s) => s.signedUrl && s.path).map((s) => [s.path as string, s.signedUrl as string]));
    }
  }
  const total = rows.reduce((s, r) => s + r.amount_paise, 0);
  const byCategory = [...rows.reduce((map, r) => map.set(r.category, (map.get(r.category) ?? 0) + r.amount_paise), new Map<string, number>())].sort((a, b) => b[1] - a[1]);

  return (
    <>
      <PageHeader
        title={copy.title}
        description={copy.text}
        actions={
          <nav aria-label="Expense type" className="flex flex-wrap gap-2">
            {(["gst", "estimate", "all"] as const).map((t) => (
              <a key={t} href={t === "all" ? `/admin/expenses?month=${month}` : `/admin/expenses?type=${t}&month=${month}`} aria-current={(billType ?? "all") === t ? "page" : undefined} className={`inline-flex h-9 items-center rounded-full border px-4 text-sm font-semibold ${(billType ?? "all") === t ? "border-royal bg-royal text-white" : "bg-white text-deep"}`}>
                {t === "gst" ? "GST" : t === "estimate" ? "Estimation" : "All"}
              </a>
            ))}
          </nav>
        }
      />
      {!isSupabaseConfigured ? <PreviewNotice /> : null}
      {typedMissing ? <p role="alert" className="mb-4 rounded-xl bg-warning-soft p-3 text-sm text-warning">GST / estimation expense types need database update 0057.</p> : null}

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <StatCard label="Spent this month" value={formatPaise(total)} icon={IndianRupee} tone="gold" />
        {billType === "gst" ? <StatCard label="GST inside these bills" value={formatPaise(rows.reduce((s, r) => s + (r.gst_paise ?? 0), 0))} icon={Receipt} /> : <StatCard label="Entries" value={String(rows.length)} icon={Receipt} />}
        <StatCard label="Biggest" value={byCategory[0] ? `${byCategory[0][0]}` : "—"} hint={byCategory[0] ? formatPaise(byCategory[0][1]) : undefined} icon={CalendarDays} tone="neutral" />
      </div>

      {can(me, "expenses", "create") ? (
        <div className="mb-6">
          <ExpenseForm key={billType ?? "all"} categories={byCategory.map(([c]) => c)} billType={billType} />
        </div>
      ) : null}

      <form action="/admin/expenses" className="mb-4 flex gap-2">
        {billType ? <input type="hidden" name="type" value={billType} /> : null}
        <input type="month" name="month" defaultValue={month} aria-label="Month" className="h-10 rounded-lg border bg-card px-3 text-sm" />
        <Button type="submit" variant="outline">Show</Button>
      </form>

      {byCategory.length ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {byCategory.map(([c, amount]) => (
            <span key={c} className="rounded-full border bg-card px-3 py-1 text-sm">
              {c}: <span className="font-semibold text-deep tabular">{formatPaise(amount)}</span>
            </span>
          ))}
        </div>
      ) : null}

      <Card className="py-0">
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="hidden md:table-cell">Paid to / note</TableHead>
                <TableHead className="hidden sm:table-cell">Paid by</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length ? (
                rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap">{formatDate(new Date(r.expense_date))}</TableCell>
                    <TableCell className="font-medium text-deep">
                      {r.category}
                      {r.receipt_path && receipts.get(r.receipt_path) ? (
                        <a href={receipts.get(r.receipt_path)} target="_blank" rel="noopener noreferrer" className="block text-xs font-normal text-royal hover:underline">Receipt</a>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {[r.paid_to, r.note].filter(Boolean).join(" · ") || "—"}
                      {r.invoice_no || r.supplier_gstin ? <span className="block text-xs">{[r.invoice_no && `Bill ${r.invoice_no}`, r.supplier_gstin].filter(Boolean).join(" · ")}</span> : null}
                      {!billType && r.bill_type ? <span className="block text-xs font-semibold text-royal">{r.bill_type === "gst" ? "GST bill" : "Estimation"}</span> : null}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">{MODE[r.payment_mode] ?? r.payment_mode}</TableCell>
                    <TableCell className="text-right font-semibold tabular">{formatPaise(r.amount_paise)}{r.gst_paise ? <span className="block text-xs font-normal text-muted-foreground">GST {formatPaise(r.gst_paise)}</span> : null}</TableCell>
                    <TableCell>{can(me, "expenses", "delete") ? <DeleteExpenseButton id={r.id} /> : null}</TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">No expenses in this month.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  );
}

export default function ExpensesPage(props: PageProps<"/admin/expenses">) {
  return (
    <StaffOnly module="expenses">
      <ExpensesContent searchParams={props.searchParams} />
    </StaffOnly>
  );
}
