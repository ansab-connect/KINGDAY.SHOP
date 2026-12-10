import type { Metadata } from "next";
import Link from "next/link";
import { BfPage } from "@/components/best-fit/ui";
import { getParties, type PartyKind } from "@/features/parties/queries";
import { formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Party Accounts" };

const TABS: { key: PartyKind | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "customer", label: "Customers" },
  { key: "supplier", label: "Suppliers" },
];

async function Content({ searchParams }: { searchParams: PageProps<"/admin/parties">["searchParams"] }) {
  const sp = await searchParams;
  const tab = sp.type === "customer" || sp.type === "supplier" ? sp.type : "all";
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const qd = q.replace(/\D/g, "");
  const all = await getParties();
  const rows = all.filter(
    (p) =>
      (tab === "all" || p.kind === tab) &&
      (!q || p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q) || p.gstin.toLowerCase().includes(q) || (qd.length >= 3 && p.phone.replace(/\D/g, "").includes(qd))),
  );
  const due = (k: PartyKind) => all.filter((p) => p.kind === k && p.balance > 0).reduce((s, p) => s + p.balance, 0);
  const qs = (o: Record<string, string>) => `/admin/parties?${new URLSearchParams({ type: tab, ...(q ? { q } : {}), ...o })}`;
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border bg-white p-4 shadow-card"><p className="text-xs text-muted-foreground">Customers owe you</p><p className="font-heading text-2xl font-bold text-deep">{formatPaise(due("customer"))}</p></div>
        <div className="rounded-2xl border bg-white p-4 shadow-card"><p className="text-xs text-muted-foreground">You owe suppliers</p><p className="font-heading text-2xl font-bold text-danger">{formatPaise(due("supplier"))}</p></div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <Link key={t.key} href={qs({ type: t.key })} aria-current={tab === t.key ? "page" : undefined} className={cn("inline-flex h-9 items-center rounded-full border px-4 text-sm font-semibold", tab === t.key ? "border-royal bg-royal text-white" : "bg-white text-deep hover:bg-muted")}>
            {t.label}
          </Link>
        ))}
        <form action="/admin/parties" className="ml-auto flex gap-2">
          <input type="hidden" name="type" value={tab} />
          <input name="q" defaultValue={q} placeholder="Name, mobile, Customer ID or GSTIN" className="h-9 w-64 rounded-lg border bg-white px-3 text-sm" />
          <button className="h-9 rounded-lg bg-royal px-4 text-sm font-semibold text-white">Search</button>
        </form>
      </div>
      <div className="overflow-x-auto rounded-2xl border bg-white shadow-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr><th className="px-3 py-2">Party</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Mobile / GSTIN</th><th className="px-3 py-2 text-right">Bills</th><th className="px-3 py-2 text-right">Billed</th><th className="px-3 py-2 text-right">Paid</th><th className="px-3 py-2 text-right">Balance</th><th className="px-3 py-2">Last</th></tr>
          </thead>
          <tbody>
            {rows.length ? rows.slice(0, 500).map((p) => (
              <tr key={p.key} className="border-t hover:bg-muted/30">
                <td className="px-3 py-2">
                  <Link href={`/admin/parties/${encodeURIComponent(p.key)}`} className="font-semibold text-royal hover:underline">{p.name || "—"}</Link>
                  {p.code ? <span className="ml-2 rounded bg-gold/60 px-1.5 py-0.5 text-[11px] font-bold text-deep">{p.code}</span> : null}
                </td>
                <td className="px-3 py-2">{p.kind === "customer" ? "Customer" : "Supplier"}</td>
                <td className="px-3 py-2 text-muted-foreground">{[p.phone, p.gstin].filter(Boolean).join(" · ") || "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{p.count}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatPaise(p.billed)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{formatPaise(p.paid)}</td>
                <td className={cn("px-3 py-2 text-right font-semibold tabular-nums", p.balance > 0 ? "text-danger" : "text-success")}>{formatPaise(p.balance)}</td>
                <td className="px-3 py-2 text-muted-foreground">{p.last || "—"}</td>
              </tr>
            )) : (
              <tr><td colSpan={8} className="px-3 py-8 text-center text-muted-foreground">No parties found.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/admin/parties">) {
  return (
    <BfPage title="Party Accounts" description="Every customer and supplier with what was billed, paid and still due. Built from sale bills, GST sales bills and purchases (cancelled bills never count)." module="accounts">
      <Content searchParams={props.searchParams} />
    </BfPage>
  );
}
