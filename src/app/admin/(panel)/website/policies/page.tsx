import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { PoliciesEditor } from "@/components/admin/policies-editor";
import { StaffOnly } from "@/components/admin/staff-only";
import { Card, CardContent } from "@/components/ui/card";
import { getPolicies } from "@/features/marketing/policies";

export const metadata: Metadata = { title: "Policies" };

async function Content() {
  const policies = await getPolicies();
  return (
    <>
      <PageHeader
        title="Policies"
        description="Shipping, returns, warranty, privacy and terms pages on the website. Payment gateways and customers look for these, so keep them filled in and current."
      />
      <Card className="shadow-card">
        <CardContent>
          <PoliciesEditor initial={policies} />
        </CardContent>
      </Card>
    </>
  );
}

export default function PoliciesPage() {
  return (
    <StaffOnly module="cms">
      <Content />
    </StaffOnly>
  );
}
