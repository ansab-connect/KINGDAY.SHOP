import type { Metadata } from "next";
import { ContactSettingsForm } from "@/components/admin/contact-settings-form";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { Card, CardContent } from "@/components/ui/card";
import { getCompany } from "@/features/company";

export const metadata: Metadata = { title: "Contact Settings" };

async function Content() {
  const company = await getCompany();
  return (
    <>
      <PageHeader title="Contact Settings" description="Phone, WhatsApp, email, address, map, working hours and social links. Every contact section and the footer on the website use these." />
      <Card className="shadow-card">
        <CardContent>
          <ContactSettingsForm initial={company} />
        </CardContent>
      </Card>
    </>
  );
}

export default function ContactSettingsPage() {
  return (
    <StaffOnly module="cms">
      <Content />
    </StaffOnly>
  );
}
