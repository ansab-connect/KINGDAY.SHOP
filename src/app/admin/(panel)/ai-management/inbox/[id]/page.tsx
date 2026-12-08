import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight, Phone } from "lucide-react";
import { StaffOnly } from "@/components/admin/staff-only";
import { ChatView } from "@/components/admin/wa/chat";
import { LeadPanel } from "@/components/admin/wa/lead-panel";
import { StarButton } from "@/components/admin/wa/star-button";
import { displayName, ModePill, ScoreBar, StagePill, timeAgo } from "@/components/admin/wa/shared";
import { getAllProducts } from "@/features/catalog/queries";
import { chatNeighbours, getContact, waStaff } from "@/features/wa/queries";
import { inServiceWindow } from "@/features/wa/store";
import { formatPaise } from "@/lib/format";

export const metadata: Metadata = { title: "WhatsApp chat" };

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [{ contact: c, messages }, staff, products] = await Promise.all([getContact(id), waStaff(), getAllProducts()]);
  if (!c) notFound();
  const near = await chatNeighbours((c.last_contact_at as string | null) ?? null);
  const navBtn = "inline-flex h-10 items-center gap-1 rounded-full border bg-white px-4 text-sm font-semibold text-deep shadow-sm hover:bg-muted";
  const interests = Object.entries(c.interests ?? {}).sort((a, b) => b[1].at.localeCompare(a[1].at));
  const signals = Object.entries(c.signals ?? {}).filter(([, v]) => v === true || (typeof v === "number" && v > 0));
  return (
    <>
      <nav className="sticky top-0 z-10 -mx-1 mb-3 flex items-center gap-2 bg-background/90 px-1 py-2 backdrop-blur" aria-label="Chats">
        <Link href="/admin/ai-management/inbox" className="inline-flex h-11 items-center gap-2 rounded-xl border-2 border-royal-200 bg-royal-50 px-5 text-base font-semibold text-royal-700 shadow-sm hover:bg-royal-100"><ArrowLeft className="size-5" /> Back</Link>
      </nav>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <StarButton contactId={c.id} starred={Boolean(c.starred)} size="lg" />
        <h1 className="text-2xl font-bold text-deep">{displayName(c)}</h1>
        <StagePill stage={c.stage} />
        <ScoreBar score={c.score} />
        <ModePill mode={c.ai_mode} />
        <a href={`https://wa.me/${c.wa_id}`} target="_blank" rel="noreferrer" className="text-sm text-muted-foreground hover:underline">+{c.wa_id}</a>
        <a href={`tel:+${c.wa_id}`} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#00a884] px-4 text-sm font-semibold text-white shadow-sm hover:bg-[#008f72]" aria-label={`Call ${displayName(c)}`}>
          <Phone className="size-4" /> Call
        </a>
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
      {/* Prev / Next sit at the bottom, not where a tap on the chat list lands: on phones a
          double tap used to hit "Next chat" at once and open the wrong customer. */}
      {near.newer || near.older ? (
        <nav className="mt-4 flex items-center gap-2" aria-label="Other chats">
          {near.newer ? <Link href={`/admin/ai-management/inbox/${near.newer}`} prefetch={false} className={navBtn} aria-label="Previous chat"><ChevronLeft className="size-4" /> Prev</Link> : null}
          <span className="ml-auto" />
          {near.older ? <Link href={`/admin/ai-management/inbox/${near.older}`} prefetch={false} className={`${navBtn} bg-[#00a884] text-white hover:bg-[#008f72]`}>Next chat <ChevronRight className="size-4" /></Link> : null}
        </nav>
      ) : null}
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
