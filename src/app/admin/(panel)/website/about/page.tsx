import type { Metadata } from "next";
import { AboutEditor } from "@/components/admin/about-editor";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { getAbout } from "@/features/marketing/about";

export const metadata: Metadata = { title: "About Us" };

async function Content() {
  const about = await getAbout();
  return (
    <>
      <PageHeader title="About Us" description="Everything on the website's About Us page: story, vision, mission, achievements, people and picture galleries. Press Save at the bottom." />
      <AboutEditor initial={about} />
    </>
  );
}

export default function AboutAdminPage() {
  return (
    <StaffOnly module="cms">
      <Content />
    </StaffOnly>
  );
}
