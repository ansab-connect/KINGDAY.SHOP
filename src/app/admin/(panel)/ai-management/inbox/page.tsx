import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { ContactFilters, ContactsTable } from "@/components/admin/wa/contacts-table";
import { Pager } from "@/components/admin/wa/shared";
import { listContacts, PAGE_SIZE, waStaff } from "@/features/wa/queries";

export const metadata: Metadata = { title: "WhatsApp Inbox" };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.slice(0, 80) || undefined;

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const f = { q: one(sp.q), stage: one(sp.stage), mode: one(sp.mode), starred: one(sp.starred) === "1", page: Number(one(sp.page)) || 1 };
  const [{ rows, total, page }, staff] = await Promise.all([listContacts(f), waStaff()]);
  return (
    <>
      <PageHeader title="WhatsApp Inbox" description="Every chat on the AI number, newest first. Open a chat to reply, pause the AI or update the lead." />
      <ContactFilters action="/admin/ai-management/inbox" q={f.q} stage={f.stage} mode={f.mode} starred={f.starred} />
      <ContactsTable rows={rows} staff={new Map(staff.map((s) => [s.id, s.name]))} />
      <Pager page={page} total={total} size={PAGE_SIZE} base="/admin/ai-management/inbox" params={{ q: f.q, stage: f.stage, mode: f.mode, starred: f.starred ? "1" : undefined }} />
    </>
  );
}

export default function Page(props: PageProps<"/admin/ai-management/inbox">) {
  return (
    <StaffOnly module="whatsapp">
      <Content searchParams={props.searchParams} />
    </StaffOnly>
  );
}
