import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BillForm, type BillEdit } from "@/components/admin/billing/bill-form";
import { EMPTY_CUSTOMER } from "@/components/admin/billing/customer-picker";
import { getBill } from "@/features/billing/bills";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { can, getCurrentUser } from "@/features/auth/session";
import { getAccountPicks } from "@/features/banks/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "New bill" };

async function NewBill({ searchParams }: { searchParams: PageProps<"/admin/billing/new">["searchParams"] }) {
  const params = await searchParams;
  const me = await getCurrentUser();
  const allowSale = can(me, "orders", "create") || can(me, "orders", "edit");
  const allowService = can(me, "billing", "create") || can(me, "service", "edit");
  const kind = params.type === "service" || !allowSale ? "service" : params.type === "advance" ? "advance" : "sale";
  const cid = typeof params.customer === "string" && /^[0-9a-f-]{36}$/i.test(params.customer) ? params.customer : null;
  const [banks, cust] = await Promise.all([
    getAccountPicks(),
    cid ? createClient().then((s) => s.from("profiles").select("id, customer_code, full_name, phone").eq("id", cid).maybeSingle()) : null,
  ]);
  const eid = typeof params.edit === "string" && /^[0-9a-f-]{36}$/i.test(params.edit) ? params.edit : null;
  const old = eid ? await getBill(eid) : null;
  const rs = (p: number) => String(p / 100);
  const edit: BillEdit | undefined =
    old && old.status === "active"
      ? {
          id: old.id,
          number: old.bill_number,
          kind: old.kind,
          customer: { ...EMPTY_CUSTOMER, id: (old as { customer_id?: string | null }).customer_id ?? null, code: old.customer_code, name: old.customer_name, phone: old.customer_phone ?? "", address: old.customer_address ?? "" },
          vehicle: old.vehicle ?? "",
          note: old.note ?? "",
          discount: old.discount ? rs(old.discount) : "",
          billDate: new Date(new Date(old.created_at).getTime() + 330 * 60_000).toISOString().slice(0, 10),
          pays: old.payments.filter((x) => x.method !== "advance").map((x) => ({ method: x.method, amount: rs(x.amount), reference: x.reference ?? "" })),
          lines: old.items.map((i) => ({ variantId: i.variant_id ?? null, description: i.description, sku: i.sku ?? undefined, qty: i.quantity, price: rs(i.unit_price), warranty: i.warranty ?? "" })),
        }
      : undefined;
  const c = cust?.data as { id: string; customer_code: string | null; full_name: string | null; phone: string | null } | null | undefined;
  const initialCustomer = c ? { id: c.id, code: c.customer_code, name: c.full_name ?? "", phone: c.phone ?? "", address: "", addresses: [] } : undefined;

  return (
    <>
      <Link href="/admin/billing" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-royal">
        <ArrowLeft aria-hidden className="size-4" /> All bills
      </Link>
      <PageHeader title={edit ? `Edit bill ${edit.number}` : "New bill"} description="Choose Sale, Service or Advance (money for a future sale), add the customer, then save." />
      {allowSale || allowService ? (
        <BillForm initialKind={kind} allowSale={allowSale} allowService={allowService} banks={banks} initialCustomer={initialCustomer} edit={edit} />
      ) : (
        <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">You don&apos;t have permission to make bills. Ask a Super Admin.</p>
      )}
    </>
  );
}

export default function NewBillPage(props: PageProps<"/admin/billing/new">) {
  return (
    <StaffOnly module="orders">
      <NewBill searchParams={props.searchParams} />
    </StaffOnly>
  );
}
