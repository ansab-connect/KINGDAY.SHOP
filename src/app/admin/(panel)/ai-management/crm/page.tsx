import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { ContactFilters, ContactsTable } from "@/components/admin/wa/contacts-table";
import { Pager } from "@/components/admin/wa/shared";
import { getAllProducts } from "@/features/catalog/queries";
import { listContacts, PAGE_SIZE, stageCounts, waStaff } from "@/features/wa/queries";
import { customerOverview } from "@/features/wa/billed";
import { formatPaise } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Customer CRM" };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 80) || undefined;
const B = "/admin/ai-management/crm";

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const f = { q: one(sp.q), stage: one(sp.stage), mode: one(sp.mode), segment: one(sp.segment), from: one(sp.from), to: one(sp.to), product: one(sp.product), assigned: one(sp.assigned), page: Number(one(sp.page)) || 1 };
  const [{ rows, total, page }, counts, staff, products] = await Promise.all([listContacts(f), stageCounts(), waStaff(), getAllProducts()]);
  const names = new Map(products.map((p) => [p.id, p.name]));
  const ov = await customerOverview(createAdminClient(), (id) => names.get(id));
  const tabs: { label: string; n: number; q: Record<string, string> }[] = [
    { label: "All Customers", n: counts.all, q: {} },
    { label: "New Leads", n: counts.new, q: { stage: "new" } },
    { label: "Interested", n: counts.interested, q: { stage: "interested" } },
    { label: "Hot Leads", n: counts.hot, q: { stage: "hot" } },
    { label: "Ready to Buy", n: counts.ready, q: { stage: "ready" } },
    { label: "Converted", n: counts.converted, q: { stage: "converted" } },
    { label: "Lost", n: counts.lost, q: { stage: "lost" } },
    { label: "Repeated Customers", n: counts.repeat, q: { segment: "repeat" } },
    { label: "Follow-up Required", n: counts.follow_up, q: { stage: "follow_up" } },
  ];
  const active = (q: Record<string, string>) => (q.stage ?? "") === (f.stage ?? "") && (q.segment ?? "") === (f.segment ?? "");
  const exportQs = new URLSearchParams(Object.entries({ stage: f.stage, segment: f.segment, from: f.from, to: f.to, product: f.product, q: f.q }).filter(([, v]) => v) as [string, string][]);
  const field = "h-10 rounded-lg border bg-white px-3 text-sm";
  return (
    <>
      <PageHeader
        title="Customer CRM"
        description="Every WhatsApp customer with conversation history, interests, products shared, orders and staff notes."
        actions={
          <>
            <a className="inline-flex h-10 items-center gap-1.5 rounded-lg border bg-white px-3 text-sm font-semibold" href={`/admin/export/leads?${exportQs}&format=xlsx`}><Download className="size-4" /> Excel</a>
            <a className="inline-flex h-10 items-center gap-1.5 rounded-lg border bg-white px-3 text-sm font-semibold" href={`/admin/export/leads?${exportQs}&format=csv`}><Download className="size-4" /> CSV</a>
          </>
        }
      />
      <section aria-label="Customer overview" className="mb-4 grid gap-3 rounded-xl border bg-white p-4 md:grid-cols-4">
        {[
          ["WhatsApp customers", String(ov.customers)],
          ["New in last 30 days", String(ov.last30)],
          ["Customers who bought", `${ov.billedCustomers} (${ov.customers ? Math.round((ov.billedCustomers / ov.customers) * 100) : 0}%)`],
          ["Billed value", `${formatPaise(ov.billedTotal)} · ${ov.waOrdersPaid} UPI orders`],
        ].map(([k, v]) => (
          <div key={k}>
            <p className="text-xs text-muted-foreground">{k}</p>
            <p className="text-lg font-bold text-deep">{v}</p>
          </div>
        ))}
        <div className="md:col-span-2">
          <p className="text-xs font-semibold text-muted-foreground">Most asked products</p>
          <ol className="mt-1 list-decimal pl-5 text-sm">{ov.topInterest.length ? ov.topInterest.map((x) => <li key={x.name}>{x.name} <span className="text-muted-foreground">· {x.n}</span></li>) : <li className="list-none text-muted-foreground">No data yet</li>}</ol>
        </div>
        <div className="md:col-span-2">
          <p className="text-xs font-semibold text-muted-foreground">Most billed products (WhatsApp customers)</p>
          <ol className="mt-1 list-decimal pl-5 text-sm">{ov.topBilled.length ? ov.topBilled.map((x) => <li key={x.name}>{x.name} <span className="text-muted-foreground">· {x.n}</span></li>) : <li className="list-none text-muted-foreground">No bills matched yet</li>}</ol>
        </div>
      </section>
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Segments">
        {tabs.map((t) => (
          <Link key={t.label} href={`${B}?${new URLSearchParams(t.q)}`} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", active(t.q) ? "border-royal bg-royal text-white" : "bg-white text-deep hover:bg-muted")}>
            {t.label} <span className="opacity-70">{t.n}</span>
          </Link>
        ))}
      </nav>
      <ContactFilters
        action={B}
        q={f.q}
        stage={f.stage}
        mode={f.mode}
        extra={
          <>
            {f.segment ? <input type="hidden" name="segment" value={f.segment} /> : null}
            <select name="product" defaultValue={f.product ?? ""} aria-label="Interested product" className={`${field} max-w-56`}>
              <option value="">Any product</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <input type="date" name="from" defaultValue={f.from} aria-label="First contact from" className={field} />
            <input type="date" name="to" defaultValue={f.to} aria-label="First contact to" className={field} />
          </>
        }
      />
      <ContactsTable rows={rows} staff={new Map(staff.map((s) => [s.id, s.name]))} />
      <Pager page={page} total={total} size={PAGE_SIZE} base={B} params={{ q: f.q, stage: f.stage, mode: f.mode, segment: f.segment, from: f.from, to: f.to, product: f.product }} />
    </>
  );
}

export default function Page(props: PageProps<"/admin/ai-management/crm">) {
  return (
    <StaffOnly module="whatsapp">
      <Content searchParams={props.searchParams} />
    </StaffOnly>
  );
}
