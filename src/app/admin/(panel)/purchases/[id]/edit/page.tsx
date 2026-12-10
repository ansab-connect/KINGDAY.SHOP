import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { PurchaseForm, type PurchaseFormInitial } from "@/components/admin/purchases/purchase-form";
import { StaffOnly } from "@/components/admin/staff-only";
import { getAccountPicks } from "@/features/banks/queries";
import { getPurchaseBill, getSuppliers, getVariantOptions } from "@/features/purchases/queries";
import { PURCHASE_KIND_LABEL, type PurchaseKind } from "@/features/purchases/shared";
import { isGeminiConfigured } from "@/lib/gemini";

export const metadata: Metadata = { title: "Edit purchase" };

type Item = { description: string; quantity: number; unit_cost_paise: number; gst_rate: number; discount_paise?: number; hsn?: string | null; variant_id: string | null; position: number };
const r = (p: unknown) => (Number(p ?? 0) ? String(Number(p) / 100) : "");

async function Edit({ params }: { params: PageProps<"/admin/purchases/[id]/edit">["params"] }) {
  const { id } = await params;
  const [bill, variants, suppliers] = await Promise.all([getPurchaseBill(id), getVariantOptions(), getSuppliers()]);
  if (!bill) notFound();
  const kind = bill.purchase_type as string;
  if ((kind !== "gst" && kind !== "estimate") || bill.status === "cancelled") {
    return (
      <p className="rounded-xl bg-warning-soft p-4 text-sm text-warning">
        {bill.status === "cancelled" ? "Cancelled purchases can't be edited." : "Earlier bills are kept as they were saved. Correct stock in Inventory."}{" "}
        <Link href={`/admin/purchases/${id}`} className="font-semibold underline">Back to the purchase</Link>
      </p>
    );
  }
  const items = [...((bill.purchase_bill_items ?? []) as unknown as Item[])].sort((a, b) => a.position - b.position);
  const initial: PurchaseFormInitial = {
    id,
    status: bill.status === "received" ? "received" : "draft",
    stock_target: bill.stock_target === "gst_only" ? "gst_only" : "website",
    paid_from: (bill.paid_from_account as string | null) ?? "",
    image_path: (bill.image_path as string | null) ?? "",
    head: {
      supplier_name: bill.supplier_name as string,
      supplier_gstin: (bill.supplier_gstin as string | null) ?? "",
      supplier_bill_no: (bill.supplier_bill_no as string | null) ?? "",
      bill_date: bill.bill_date as string,
      payment_mode: (bill.payment_mode as string | null) ?? "",
      paid: r(bill.paid_paise),
      other_charges: r(bill.other_charges_paise),
      notes: (bill.notes as string | null) ?? "",
      tax_type: bill.tax_type === "inter" ? "inter" : "intra",
      place_of_supply: (bill.place_of_supply as string | null) ?? "",
    },
    lines: items.map((i) => ({ variant_id: i.variant_id ?? "", description: i.description, quantity: String(i.quantity), unit_cost: r(i.unit_cost_paise), gst_rate: String(Number(i.gst_rate)), discount: r(i.discount_paise), hsn: i.hsn ?? "" })),
  };
  return (
    <>
      <Link href={`/admin/purchases/${id}`} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-royal">
        <ArrowLeft aria-hidden className="size-4" /> Back to the purchase
      </Link>
      <PageHeader title={`Edit ${PURCHASE_KIND_LABEL[kind as PurchaseKind].toLowerCase()} ${bill.bill_number as string}`} description={bill.status === "received" ? "This purchase is received: saving corrects stock by the difference only. Every change is kept in the audit log." : "Draft: no stock yet. Mark it received when the goods arrive."} />
      <PurchaseForm banks={await getAccountPicks()} variants={variants} suppliers={suppliers} aiEnabled={isGeminiConfigured()} kind={kind as PurchaseKind} initial={initial} />
    </>
  );
}

export default function EditPurchasePage(props: PageProps<"/admin/purchases/[id]/edit">) {
  return (
    <StaffOnly module="purchases">
      <Edit params={props.params} />
    </StaffOnly>
  );
}
