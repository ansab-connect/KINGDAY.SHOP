import type { Metadata } from "next";
import Link from "next/link";
import { BfPage } from "@/components/best-fit/ui";
import { MoneyAccountForm, MoveMoneyForm } from "@/components/admin/banks/bank-forms";
import { getAccountPicks, getMoneyAccounts } from "@/features/banks/queries";
import { formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Banks & Cash" };

async function Content() {
  const [accounts, picks] = await Promise.all([getMoneyAccounts(), getAccountPicks()]);
  const total = accounts.filter((a) => a.is_active).reduce((s, a) => s + a.balance, 0);
  return (
    <>
      <div className="rounded-2xl border bg-white p-4 shadow-card"><p className="text-xs text-muted-foreground">Total money (cash + banks)</p><p className="font-heading text-2xl font-bold text-deep">{formatPaise(total)}</p></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {accounts.map((a) => (
          <Link key={a.id} href={`/admin/accounts/banks/${a.id}`} className={cn("rounded-2xl border bg-white p-4 shadow-card hover:border-royal", !a.is_active && "opacity-60")}>
            <p className="text-xs font-semibold uppercase text-muted-foreground">{a.kind === "cash" ? "Cash" : a.bank_name || "Bank"}{a.is_default ? " · default for UPI" : ""}</p>
            <p className="font-heading text-lg font-bold text-deep">{a.name}</p>
            <p className="text-xs text-muted-foreground">{[a.holder, a.account_last4 && `··${a.account_last4}`, a.upi_id].filter(Boolean).join(" · ")}</p>
            <p className={cn("mt-2 font-heading text-xl font-bold tabular-nums", a.balance < 0 ? "text-danger" : "text-success")}>{formatPaise(a.balance)}</p>
            <p className="text-xs text-muted-foreground">In {formatPaise(a.in)} · Out {formatPaise(a.out)}</p>
          </Link>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border bg-white p-5 shadow-card">
          <h2 className="mb-3 font-heading text-lg font-bold text-deep">Deposit · Withdraw · Transfer</h2>
          {picks.length ? <MoveMoneyForm accounts={picks} /> : <p className="text-sm text-muted-foreground">Add an account first.</p>}
        </section>
        <section className="rounded-2xl border bg-white p-5 shadow-card">
          <h2 className="mb-3 font-heading text-lg font-bold text-deep">Add a bank or cash account</h2>
          <MoneyAccountForm />
        </section>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <BfPage title="Banks & Cash" description="Cash in hand and every bank account. Bill payments go in automatically (cash → Cash, UPI / card → the bank picked on the bill); purchase payments go out of the account picked. Deposit, withdraw and transfer by hand here." module="accounts">
      <Content />
    </BfPage>
  );
}
