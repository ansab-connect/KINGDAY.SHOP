import type { Metadata } from "next";
import { StaffOnly } from "@/components/admin/staff-only";
import { TypedPurchaseList } from "@/components/admin/purchases/typed-purchase-list";

export const metadata: Metadata = { title: "GST Purchases" };

async function Content({ searchParams }: { searchParams: PageProps<"/admin/purchases/gst">["searchParams"] }) {
  return <TypedPurchaseList kind="gst" sp={await searchParams} />;
}

export default function Page(props: PageProps<"/admin/purchases/gst">) {
  return (
    <StaffOnly module="purchases">
      <Content searchParams={props.searchParams} />
    </StaffOnly>
  );
}
