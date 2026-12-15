import type { Metadata } from "next";
import { LittleRoyalsEditor } from "@/components/admin/little-royals-editor";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { Card, CardContent } from "@/components/ui/card";
import { getLittleRoyals } from "@/features/marketing/little-royals";

export const metadata: Metadata = { title: "Little Kings & Queens" };

async function Content() {
  const items = await getLittleRoyals();
  return (
    <>
      <PageHeader title="Little Kings & Queens" description="Photos of kids with their KING DAY rides. They scroll on their own on the homepage, below “Why families choose us”. Ask the parents before adding a photo." />
      <Card className="shadow-card">
        <CardContent>
          <LittleRoyalsEditor initial={items} />
        </CardContent>
      </Card>
    </>
  );
}

export default function LittleRoyalsPage() {
  return (
    <StaffOnly module="cms">
      <Content />
    </StaffOnly>
  );
}
