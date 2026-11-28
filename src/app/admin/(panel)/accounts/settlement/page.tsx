import type { Metadata } from "next";
import Link from "next/link";
import { OpButton, OpForm } from "@/components/best-fit/op-form";
import { BfPage, DataTable, Panel, Stats, day, label, rupees, type SP } from "@/components/best-fit/ui";
import { getPeople, personName } from "@/features/best-fit/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Travel Settlement" };

type Pi = { id: string; invoice_number: string; booking_id: string; customer_name: string; customer_mobile: string; distance_km: number; total_paise: number; amount_paid: number; balance: number; created_at: string; service_bookings: { booking_code: string } | null };
type Bk = { id: string; booking_code: string; customer_name: string | null; verified_distance_km: number | null; estimated_distance_km: number | null; status: string; created_at: string };
type Rc = { id: string; reclaim_number: string; claimant_id: string; category: string; expense_date: string; amount_paise: number; approved_paise: number | null; description: string; booking_id: string | null; status: string; service_bookings: { booking_code: string } | null };

const METHODS = [{ value: "cash", label: "Cash" }, { value: "upi", label: "UPI" }, { value: "bank_transfer", label: "Bank transfer" }, { value: "online", label: "Online" }, { value: "card", label: "Card" }];

/** One place to settle every inspection / travel charge: collect from customers, pay staff travel. */
async function Content() {
  const supabase = await createClient();
  const [{ data: pis }, { data: bks }, { data: rcs }, people] = await Promise.all([
    supabase.from("inspection_pre_invoices").select("id, invoice_number, booking_id, customer_name, customer_mobile, distance_km, total_paise, amount_paid, balance, created_at, service_bookings(booking_code)").eq("status", "issued").gt("balance", 0).order("created_at").limit(300),
    supabase.from("service_bookings").select("id, booking_code, customer_name, verified_distance_km, estimated_distance_km, status, created_at").neq("status", "cancelled").not("verified_distance_km", "is", null).order("created_at", { ascending: false }).limit(300),
    supabase.from("service_reclaims").select("id, reclaim_number, claimant_id, category, expense_date, amount_paise, approved_paise, description, booking_id, status, service_bookings(booking_code)").in("category", ["travel", "fuel", "parking", "toll"]).in("status", ["submitted", "under_review", "approved", "partially_approved"]).order("created_at").limit(300),
    getPeople(),
  ]);
  const collect = (pis ?? []) as unknown as Pi[];
  const reclaims = (rcs ?? []) as unknown as Rc[];
  // Bookings with a verified distance but no pre-invoice at all yet.
  const billed = new Set<string>();
  if (bks?.length) {
    const { data: any } = await supabase.from("inspection_pre_invoices").select("booking_id").eq("status", "issued").in("booking_id", bks.map((b) => b.id));
    for (const r of any ?? []) billed.add(r.booking_id as string);
  }
  const toBill = ((bks ?? []) as Bk[]).filter((b) => !billed.has(b.id));
  const toPay = reclaims.filter((r) => r.status === "approved" || r.status === "partially_approved");
  const toReview = reclaims.filter((r) => r.status === "submitted" || r.status === "under_review");

  return (
    <>
      <Stats items={[
        { label: "To collect from customers", value: rupees(collect.reduce((n, r) => n + r.balance, 0)), hint: `${collect.length} pre-invoice(s)` },
        { label: "Jobs not billed yet", value: String(toBill.length), hint: "Distance verified, no pre-invoice" },
        { label: "Staff travel to pay", value: rupees(toPay.reduce((n, r) => n + (r.approved_paise ?? r.amount_paise), 0)), hint: `${toPay.length} approved` },
        { label: "Travel claims to check", value: String(toReview.length) },
      ]} />

      <Panel title="1. Collect inspection / travel charge from customers" description="Unpaid or part-paid pre-invoices. Record the payment here; it goes to the service account.">
        <DataTable rows={collect} empty="All travel charges are collected." cols={[
          { key: "n", label: "Pre-invoice", render: (r) => <><Link href={`/service-invoice/pre/${r.id}`} target="_blank" className="font-mono font-semibold text-royal">{r.invoice_number}</Link><p className="text-xs text-muted-foreground">{day(r.created_at)}</p></> },
          { key: "b", label: "Job", render: (r) => <><Link href={`/admin/service/${r.booking_id}`} className="font-mono text-xs text-royal">{r.service_bookings?.booking_code}</Link><p>{r.customer_name}</p><p className="text-xs text-muted-foreground">{r.customer_mobile}</p></> },
          { key: "k", label: "Km", render: (r) => `${r.distance_km} km` },
          { key: "a", label: "Total / balance", render: (r) => <>{rupees(r.total_paise)}<p className="text-xs font-semibold text-warning">Due {rupees(r.balance)}</p></> },
          { key: "x", label: "Settle", render: (r) => (
            <OpForm op="payment.record" hidden={{ pre_invoice_id: r.id }} columns={3} submitLabel="Settle" initial={{ amount_paise: r.balance, method: "cash" }}
              fields={[{ name: "amount_paise", label: "Amount (₹)", type: "money", required: true }, { name: "method", label: "Method", type: "select", required: true, options: METHODS }, { name: "reference", label: "Ref" }]} />
          ) },
        ]} />
      </Panel>

      {toBill.length ? (
        <Panel title="2. Jobs with distance but no pre-invoice" description="Create the travel charge bill from the km slab, then settle it above.">
          <DataTable rows={toBill} cols={[
            { key: "b", label: "Job", render: (r) => <Link href={`/admin/service/${r.id}`} className="font-mono text-royal">{r.booking_code}</Link> },
            { key: "c", label: "Customer", render: (r) => r.customer_name ?? "—" },
            { key: "k", label: "Km", render: (r) => `${r.verified_distance_km} km` },
            { key: "x", label: "", render: (r) => <OpButton op="preinvoice.create" values={{ booking_id: r.id }} label="Create pre-invoice" /> },
          ]} />
        </Panel>
      ) : null}

      <Panel title="3. Pay staff travel (fuel, parking, toll)" description="Approve the technician's travel claim, then mark it paid.">
        <DataTable rows={[...toReview, ...toPay]} empty="No travel claims waiting." cols={[
          { key: "n", label: "Claim", render: (r) => <><p className="font-mono font-semibold">{r.reclaim_number}</p><p className="text-xs text-muted-foreground">{day(r.expense_date)}</p></> },
          { key: "c", label: "Staff", render: (r) => personName(people, r.claimant_id) },
          { key: "d", label: "What", render: (r) => <>{label(r.category)}<p className="text-xs text-muted-foreground">{r.description}</p>{r.booking_id ? <Link href={`/admin/service/${r.booking_id}`} className="font-mono text-xs text-royal">{r.service_bookings?.booking_code}</Link> : null}</> },
          { key: "a", label: "Amount", render: (r) => rupees(r.approved_paise ?? r.amount_paise) },
          { key: "x", label: "", render: (r) => (
            <div className="flex flex-col gap-1">
              {r.status === "submitted" || r.status === "under_review" ? (
                <>
                  <OpButton op="reclaim.review" values={{ id: r.id, decision: "approved" }} label="Approve" confirmText={`Approve ${rupees(r.amount_paise)}?`} />
                  <OpButton op="reclaim.review" values={{ id: r.id, decision: "partially_approved" }} label="Approve part" tone="gold" ask="Approved amount (₹)" askType="money" askKey="amount_paise" />
                  <OpButton op="reclaim.review" values={{ id: r.id, decision: "rejected" }} label="Reject" tone="danger" ask="Reason" askKey="note" />
                </>
              ) : (
                <>
                  <OpButton op="reclaim.pay" values={{ id: r.id, method: "cash" }} label="Paid in cash" confirmText="Mark as paid in cash?" />
                  <OpButton op="reclaim.pay" values={{ id: r.id, method: "upi" }} label="Paid by UPI" tone="neutral" ask="UPI reference" askKey="reference" />
                </>
              )}
            </div>
          ) },
        ]} />
      </Panel>
    </>
  );
}

export default function Page(props: SP) {
  void props;
  return <BfPage title="Travel Settlement" description="Inspection and travel charges in one place: collect from customers, pay staff travel." module="accounts"><Content /></BfPage>;
}
