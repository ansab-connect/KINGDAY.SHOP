import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { AiSettingsForm } from "@/components/admin/wa/settings-form";
import { getAiSettings } from "@/features/wa/queries";

export const metadata: Metadata = { title: "AI Agent Settings" };

async function Content() {
  const s = await getAiSettings();
  return (
    <>
      <PageHeader title="AI Agent Settings" description="How the KING DAY sales assistant talks: on/off, style, store facts, limits. Malayalam, English and Manglish are detected automatically." />
      <AiSettingsForm initial={s} part="agent" />
    </>
  );
}

export default function Page() {
  return (
    <StaffOnly module="whatsapp">
      <Content />
    </StaffOnly>
  );
}
