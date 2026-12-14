import type { Metadata } from "next";
import { StaffOnly } from "@/components/admin/staff-only";
import { BillTypeChoice } from "@/components/admin/bill-type-choice";

export const metadata: Metadata = { title: "Sale Bill" };

export default function Page() {
  return (
    <StaffOnly module="orders">
      <BillTypeChoice
        heading="Sale bill"
        text="Choose the bill type."
        gst={{ title: "GST bill", text: "Tax invoice (MOTHERBITS TECHNOLOGIES LLP). Counts in GST returns.", href: "/admin/accounts/gst-invoices", list: "/admin/accounts/gst-invoices", listLabel: "All GST sale bills" }}
        estimate={{ title: "Estimate bill", text: "KING DAY counter bill. Never in GST reports.", href: "/admin/billing/new", list: "/admin/billing", listLabel: "All estimate bills" }}
      />
    </StaffOnly>
  );
}
