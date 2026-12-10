import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BfPage } from "@/components/best-fit/ui";
import { CancelTxnButton, MoneyAccountForm, MoveMoneyForm } from "@/components/admin/banks/bank-forms";
import { getAccountPicks, getAccountTxns, getMoneyAccounts } from "@/features/banks/queries";
import { formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Bank statement" };

const KIND: Record<string, string> = { sale: "Bill payment", purchase: "Purchase payment", deposit: "Deposit", withdraw: "Withdrawal", transfer: "Transfer", party_in: "Received from party", party_out: "Paid to party", expense: "Expense", adjustment: "Adjustment", advance: "Advance (future sale)" };

async function Content({ params }: { params: PageProps<"/admin/accounts/banks/[id]">["params"] }) {
  const { id } = await params;
  const [accounts, picks, txns] = await Promise.all([getMoneyAccounts(), getAccountPicks(), getAccountTxns(id)]);
  const a = accounts.find((x) => x.id === id);
  if (!a) notFound();
  // Running balance, oldest first.
  const asc = [...txns].reverse();
  let run = a.opening;
  const bal = new Map<string, number>();
  for (const t of asc) {
    if (!t.cancelled) run += t.direction === "in" ? t.amount : -t.amount;
    bal.set(t.id, run);
  }
  return (
    <>
      <Link href="/admin/accounts/banks" className="-mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-royal"><ArrowLeft aria-hidden className="size-4" /> Banks &amp; Cash</Link>
      <div className="rounded-2xl border bg-white p-5 shadow-card">
        <p className="text-xs font-semibold uppercase text-muted-foreground">{a.kind === "cash" ? "Cash" : a.bank_name || "Bank"}</p>
        <h2 className="font-heading text-xl font-bold text-deep">{a.name}</h2>
        <p className="text-sm text-muted-foreground">{[a.holder, a.account_last4 && `··${a.account_last4}`, a.upi_id].filter(Boolean).join(" · ")}</p>
        <p className={cn("mt-2 font-heading text-2xl font-bold", a.balance < 0 ? "text-danger" : "text-success")}>{formatPaise(a.balance)}</p>
        <p className="text-xs text-muted-foreground">Opening {formatPaise(a.opening)} · In {formatPaise(a.in)} · Out {formatPaise(a.out)}</p>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-white shadow-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">What</th><th className="px-3 py-2">Party / note</th><th className="px-3 py-2">Method</th><th className="px-3 py-2 text-right">In</th><th className="px-3 py-2 text-right">Out</th><th className="px-3 py-2 text-right">Balance</th><th /></tr>
          </thead>
          <tbody>
            {txns.length ? txns.map((t) => (
              <tr key={t.id} className={cn("border-t", t.cancelled && "text-muted-foreground line-through")}>
                <td className="px-3 py-2">{t.txn_date}</td>
                <td className="px-3 py-2">{KIND[t.kind] ?? t.kind}</td>
                <td className="px-3 py-2">{[t.party_name, t.note].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-3 py-2 uppercase">{t.method ?? ""}</td>
                <td className="px-3 py-2 text-right tabular-nums text-success">{t.direction === "in" ? formatPaise(t.amount) : ""}</td>
                <td className="px-3 py-2 text-right tabular-nums text-danger">{t.direction === "out" ? formatPaise(t.amount) : ""}</td>
                <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatPaise(bal.get(t.id) ?? 0)}</td>
                <td className="px-3 py-2">{!t.cancelled && !t.ref_type ? <CancelTxnButton id={t.id} /> : null}</td>
              </tr>
            )) : <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">No entries yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-white p-5 shadow-card"><h2 className="mb-3 font-heading text-lg font-bold text-deep">Deposit · Withdraw · Transfer</h2><MoveMoneyForm accounts={picks} fixed={a.id} /></section>
        <section className="rounded-2xl border bg-white p-5 shadow-card"><h2 className="mb-3 font-heading text-lg font-bold text-deep">Edit account</h2><MoneyAccountForm initial={a} /></section>
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/admin/accounts/banks/[id]">) {
  return (
    <BfPage title="Bank statement" module="accounts">
      <Content params={props.params} />
    </BfPage>
  );
}
