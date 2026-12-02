import type { Metadata } from "next";
import { StaffOnly } from "@/components/admin/staff-only";
import { TypedPurchaseList } from "@/components/admin/purchases/typed-purchase-list";

export const metadata: Metadata = { title: "Estimation Purchases" };

async function Content({ searchParams }: { searchParams: PageProps<"/admin/purchases/estimate">["searchParams"] }) {
  return <TypedPurchaseList kind="estimate" sp={await searchParams} />;
}

export default function Page(props: PageProps<"/admin/purchases/estimate">) {
  return (
    <StaffOnly module="purchases">
      <Content searchParams={props.searchParams} />
    </StaffOnly>
  );
}
