import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { PreviewNotice } from "@/components/admin/preview-notice";
import { PurchaseForm } from "@/components/admin/purchases/purchase-form";
import { StaffOnly } from "@/components/admin/staff-only";
import { getAccountPicks } from "@/features/banks/queries";
import { getSuppliers, getVariantOptions } from "@/features/purchases/queries";
import { isSupabaseConfigured } from "@/lib/env";
import { isGeminiConfigured } from "@/lib/gemini";

export const metadata: Metadata = { title: "New purchase" };

const COPY = {
  gst: { back: "/admin/purchases/gst", backLabel: "GST purchases", title: "New GST purchase", text: "Enter the supplier's GST tax invoice (or import a photo). Save as draft, or mark received to add the stock." },
  estimate: { back: "/admin/purchases/estimate", backLabel: "Estimation purchases", title: "New estimation purchase", text: "A purchase on an estimate bill (no GST). Save it; stock is added only when you mark it received." },
  standard: { back: "/admin/purchases", backLabel: "All purchases", title: "New purchase", text: "Import the supplier bill with a photo, or type it in. Check the items, then save to add the stock." },
} as const;

async function NewPurchase({ searchParams }: { searchParams: PageProps<"/admin/purchases/new">["searchParams"] }) {
  const sp = await searchParams;
  const kind = sp.type === "gst" || sp.type === "estimate" ? sp.type : undefined;
  const c = COPY[kind ?? "standard"];
  const [variants, suppliers] = isSupabaseConfigured ? await Promise.all([getVariantOptions(), getSuppliers()]) : [[], []];
  return (
    <>
      <Link href={c.back} className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-royal">
        <ArrowLeft aria-hidden className="size-4" /> {c.backLabel}
      </Link>
      <PageHeader title={c.title} description={c.text} />
      {!isSupabaseConfigured ? <PreviewNotice /> : null}
      <PurchaseForm banks={await getAccountPicks()} key={kind ?? "standard"} variants={variants} suppliers={suppliers} aiEnabled={isGeminiConfigured()} kind={kind} />
    </>
  );
}

export default function NewPurchasePage(props: PageProps<"/admin/purchases/new">) {
  return (
    <StaffOnly module="purchases">
      <NewPurchase searchParams={props.searchParams} />
    </StaffOnly>
  );
}
