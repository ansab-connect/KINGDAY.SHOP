import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { BfPage } from "@/components/best-fit/ui";
import { PartyPaymentForm } from "@/components/admin/banks/bank-forms";
import { getAccountPicks } from "@/features/banks/queries";
import { getParties } from "@/features/parties/queries";
import { formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Party ledger" };

/** One party's ledger: every bill with billed, paid and the running balance. */
async function Content({ params }: { params: PageProps<"/admin/parties/[key]">["params"] }) {
  const key = decodeURIComponent((await params).key);
  const [parties, accounts] = await Promise.all([getParties(), getAccountPicks()]);
  const p = parties.find((x) => x.key === key);
  if (!p) notFound();
  const entries = [...p.entries].sort((a, b) => a.date.localeCompare(b.date));
  let run = 0;
  const newBill =
    p.kind === "customer"
      ? [["/admin/billing/new?type=sale", "New sale bill"], ["/admin/accounts/gst-invoices", "New GST sales bill"]]
      : [["/admin/purchases/new?type=gst", "New GST purchase"], ["/admin/purchases/new?type=estimate", "New estimation purchase"]];
  return (
    <>
      <Link href={`/admin/parties?type=${p.kind}`} className="-mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-royal"><ArrowLeft aria-hidden className="size-4" /> Party Accounts</Link>
      <div className="rounded-2xl border bg-white p-5 shadow-card">
        <p className="text-xs font-semibold uppercase text-muted-foreground">{p.kind === "customer" ? "Customer" : "Supplier"}</p>
        <h2 className="font-heading text-xl font-bold text-deep">{p.name || "—"} {p.code ? <span className="ml-1 rounded bg-gold/60 px-1.5 py-0.5 align-middle text-xs">{p.code}</span> : null}</h2>
        <p className="text-sm text-muted-foreground">{[p.phone, p.gstin && `GSTIN ${p.gstin}`].filter(Boolean).join(" · ")}</p>
        <div className="mt-3 grid grid-cols-3 gap-3 text-sm">
          <div><p className="text-xs text-muted-foreground">Billed</p><p className="font-semibold">{formatPaise(p.billed)}</p></div>
          <div><p className="text-xs text-muted-foreground">Paid</p><p className="font-semibold">{formatPaise(p.paid)}</p></div>
          <div><p className="text-xs text-muted-foreground">{p.kind === "customer" ? "They owe" : "You owe"}</p><p className={cn("font-semibold", p.balance > 0 ? "text-danger" : "text-success")}>{formatPaise(p.balance)}</p></div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {newBill.map(([href, label]) => <Link key={href} href={href} className="inline-flex h-9 items-center rounded-lg border px-3 text-sm font-semibold text-royal hover:bg-royal-50">{label}</Link>)}
        </div>
      </div>
      {accounts.length ? (
        <section className="rounded-2xl border bg-white p-5 shadow-card">
          <h2 className="mb-1 font-heading text-lg font-bold text-deep">{p.kind === "customer" ? "Receive money" : "Pay money"}</h2>
          <p className="mb-3 text-xs text-muted-foreground">Split if needed: e.g. part cash, part UPI into a bank. It goes into Banks &amp; Cash.</p>
          <PartyPaymentForm accounts={accounts} party={{ key: p.key, kind: p.kind, name: p.name, balance: p.balance }} />
        </section>
      ) : null}
      <div className="overflow-x-auto rounded-2xl border bg-white shadow-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr><th className="px-3 py-2">Date</th><th className="px-3 py-2">Bill</th><th className="px-3 py-2">Type</th><th className="px-3 py-2 text-right">Billed</th><th className="px-3 py-2 text-right">Paid</th><th className="px-3 py-2 text-right">Balance</th></tr>
          </thead>
          <tbody>
            {entries.length ? entries.map((e) => {
              run += e.amount - e.paid;
              return (
                <tr key={e.id} className="border-t">
                  <td className="px-3 py-2">{e.date}</td>
                  <td className="px-3 py-2"><Link href={e.href} className="font-medium text-royal hover:underline">{e.ref}</Link></td>
                  <td className="px-3 py-2">{e.type}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatPaise(e.amount)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatPaise(e.paid)}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatPaise(run)}</td>
                </tr>
              );
            }) : <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">No bills yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/admin/parties/[key]">) {
  return (
    <BfPage title="Party ledger" module="accounts">
      <Content params={props.params} />
    </BfPage>
  );
}
