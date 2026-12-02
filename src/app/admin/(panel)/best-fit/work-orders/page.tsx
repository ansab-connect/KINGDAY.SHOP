import type { Metadata } from "next";
import Link from "next/link";
import { BfPage, DataTable, Panel, Status, Tabs, day, param, when, type SP } from "@/components/best-fit/ui";
import { getGroups, getPeople, personName } from "@/features/best-fit/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Work Orders" };

type WO = { id: string; work_order_number: string; booking_id: string; technician_id: string | null; group_id: string | null; status: string; scheduled_date: string | null; scheduled_slot: string | null; created_at: string; service_bookings: { booking_code: string; customer_name: string; category_label: string | null; category: string } | null };
const OPEN = "(cancelled,reassigned,completed,ready_for_delivery,invoiced)";

async function Content({ searchParams }: SP) {
  const sp = await searchParams;
  const tab = ["open", "done", "closed"].includes(param(sp, "tab")) ? param(sp, "tab") : "open";
  const find = param(sp, "q").trim().toLowerCase();
  const supabase = await createClient();
  let q = supabase.from("work_orders").select("id, work_order_number, booking_id, technician_id, group_id, status, scheduled_date, scheduled_slot, created_at, service_bookings(booking_code, customer_name, category_label, category)").order("created_at", { ascending: false }).limit(500);
  q = tab === "open" ? q.not("status", "in", OPEN) : tab === "done" ? q.in("status", ["completed", "ready_for_delivery", "invoiced"]) : q.in("status", ["cancelled", "reassigned"]);
  const [{ data, error }, people, groups] = await Promise.all([q, getPeople(), getGroups()]);
  const all = (data ?? []) as unknown as WO[];
  const rows = find
    ? all.filter((r) => `${r.work_order_number} ${r.service_bookings?.booking_code ?? ""} ${r.service_bookings?.customer_name ?? ""} ${personName(people, r.technician_id)}`.toLowerCase().includes(find))
    : all;
  return (
    <>
      <Tabs current={tab} tabs={[{ key: "open", label: "Open", href: `?tab=open${find ? `&q=${encodeURIComponent(find)}` : ""}` }, { key: "done", label: "Completed", href: `?tab=done${find ? `&q=${encodeURIComponent(find)}` : ""}` }, { key: "closed", label: "Cancelled / reassigned", href: `?tab=closed${find ? `&q=${encodeURIComponent(find)}` : ""}` }]} />
      <form className="flex flex-wrap gap-2" role="search">
        <input type="hidden" name="tab" value={tab} />
        <input name="q" defaultValue={find} placeholder="Search WO, booking ID, customer or technician" className="h-10 min-w-0 flex-1 rounded-lg border bg-white px-3 text-sm sm:max-w-sm" />
        <button className="h-10 rounded-lg bg-royal px-4 text-sm font-semibold text-white">Search</button>
        {find ? <Link href={`?tab=${tab}`} className="inline-flex h-10 items-center rounded-lg border px-3 text-sm">Clear</Link> : null}
      </form>
      {error ? <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger">Could not load work orders: {error.message}</p> : null}
      <Panel title={`${rows.length} work orders`} description="Each work order belongs to one Service Booking ID. Reassigning closes the old order and keeps it in history.">
        <DataTable rows={rows} cols={[
          { key: "n", label: "Work order", render: (r) => <><p className="font-mono font-semibold">{r.work_order_number}</p><p className="text-xs text-muted-foreground">{when(r.created_at)}</p></> },
          { key: "b", label: "Booking", render: (r) => <><Link href={`/admin/service/${r.booking_id}`} className="font-mono text-xs text-royal">{r.service_bookings?.booking_code}</Link><p className="text-xs">{r.service_bookings?.customer_name} · {r.service_bookings?.category_label ?? r.service_bookings?.category}</p></> },
          { key: "t", label: "Technician", render: (r) => <>{personName(people, r.technician_id)}{r.group_id ? <p className="text-xs text-muted-foreground">{groups.find((g) => g.id === r.group_id)?.name}</p> : null}</> },
          { key: "d", label: "Scheduled", render: (r) => (r.scheduled_date ? `${day(r.scheduled_date)}${r.scheduled_slot ? ` · ${r.scheduled_slot}` : ""}` : "—") },
          { key: "s", label: "Status", render: (r) => <Status s={r.status} /> },
          { key: "o", label: "", render: (r) => <Link href={`/admin/service/${r.booking_id}`} className="inline-flex h-8 items-center rounded-lg border px-3 text-xs font-semibold text-royal hover:bg-royal-50">Open</Link> },
        ]} />
      </Panel>
    </>
  );
}

export default function Page(props: SP) {
  return <BfPage title="Work Orders" description="Every technician job, one per Service Booking. Open a row to assign, schedule or update it." module="best_fit" actions={<Link href="/admin/best-fit" className="inline-flex h-10 items-center rounded-lg bg-royal px-4 text-sm font-semibold text-white">Assign new work</Link>}><Content {...props} /></BfPage>;
}
