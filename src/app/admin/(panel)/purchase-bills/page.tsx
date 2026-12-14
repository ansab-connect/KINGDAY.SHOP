import type { Metadata } from "next";
import { StaffOnly } from "@/components/admin/staff-only";
import { BillTypeChoice } from "@/components/admin/bill-type-choice";

export const metadata: Metadata = { title: "Purchase" };

export default function Page() {
  return (
    <StaffOnly module="purchases">
      <BillTypeChoice
        heading="Purchase"
        text="Choose the purchase type."
        gst={{ title: "GST purchase", text: "Supplier GST bill. Adds GST stock and input tax credit.", href: "/admin/purchases/new?type=gst", list: "/admin/purchases/gst", listLabel: "All GST purchases" }}
        estimate={{ title: "Estimate purchase", text: "Purchase without GST. Never in GST reports.", href: "/admin/purchases/new?type=estimate", list: "/admin/purchases/estimate", listLabel: "All estimate purchases" }}
      />
    </StaffOnly>
  );
}
