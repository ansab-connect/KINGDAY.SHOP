import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StaffOnly } from "@/components/admin/staff-only";
import { ChatView } from "@/components/admin/wa/chat";
import { LeadPanel } from "@/components/admin/wa/lead-panel";
import { displayName, ModePill, ScoreBar, StagePill, timeAgo } from "@/components/admin/wa/shared";
import { getAllProducts } from "@/features/catalog/queries";
import { getContact, waStaff } from "@/features/wa/queries";
import { inServiceWindow } from "@/features/wa/store";
import { formatPaise } from "@/lib/format";

export const metadata: Metadata = { title: "WhatsApp chat" };

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ contact: c, messages }, staff, products] = await Promise.all([getContact(id), waStaff(), getAllProducts()]);
  if (!c) notFound();
  const interests = Object.entries(c.interests ?? {}).sort((a, b) => b[1].at.localeCompare(a[1].at));
  const signals = Object.entries(c.signals ?? {}).filter(([, v]) => v === true || (typeof v === "number" && v > 0));
  return (
    <>
      <Link href="/admin/ai-management/inbox" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-royal hover:underline"><ArrowLeft className="size-4" /> Inbox</Link>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-deep">{displayName(c)}</h1>
        <StagePill stage={c.stage} />
        <ScoreBar score={c.score} />
        <ModePill mode={c.ai_mode} />
        <a href={`https://wa.me/${c.wa_id}`} target="_blank" rel="noreferrer" className="text-sm text-muted-foreground hover:underline">+{c.wa_id}</a>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_22rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <ChatView
            contactId={c.id}
            mode={c.ai_mode}
            windowOpen={inServiceWindow(c)}
            messages={messages}
            products={products.map((p) => ({ id: p.id, name: p.name, price: formatPaise(p.price), stock: p.stock }))}
          />
          <section className="grid gap-2 rounded-2xl border bg-white p-4 text-sm shadow-card">
            <h2 className="font-heading font-semibold text-deep">Customer profile</h2>
            <p><b>Summary:</b> {c.summary || "-"}</p>
            <p><b>Interested products:</b> {interests.length ? interests.map(([, v]) => `${v.name ?? "Product"} (${formatPaise(v.price)}${v.in_stock ? "" : ", was out of stock"})`).join(", ") : "-"}</p>
            <p><b>Questions:</b> {c.questions?.length ? c.questions.join(" | ") : "-"}</p>
            <p><b>Signals:</b> {signals.length ? signals.map(([k, v]) => (v === true ? k.replace(/_/g, " ") : `${k} ${v}`)).join(", ") : "-"}</p>
            <p className="text-xs text-muted-foreground">
              First contact {timeAgo(c.first_contact_at)} · last {timeAgo(c.last_contact_at)} · {c.message_count} messages · visits {c.visit_count} · language {c.language} · {c.opted_in ? "opted in" : "sent STOP"}
              {c.user_id ? " · linked website customer" : ""}
            </p>
          </section>
        </div>
        <LeadPanel
          staff={staff}
          lead={{ id: c.id, name: c.name, location: c.location, stage: c.stage, score: c.score, score_locked: c.score_locked, assigned_to: c.assigned_to, follow_up_at: (c.follow_up_at as string | null) ?? null, follow_up_note: (c.follow_up_note as string | null) ?? null }}
        />
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/admin/ai-management/inbox/[id]">) {
  return (
    <StaffOnly module="whatsapp">
      <Content params={props.params} />
    </StaffOnly>
  );
}
