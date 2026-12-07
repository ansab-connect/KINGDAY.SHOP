"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, Image as ImageIcon, Pause, Play, Send, StickyNote, UserRound } from "lucide-react";
import { addNoteAction, sendManualReplyAction, sendProductsAction, setAiModeAction } from "@/features/wa/actions";
import { cn } from "@/lib/utils";
import { areaCls, btnCls, btnOutline, inputCls, Spin, Status, useAction } from "@/components/admin/wa/ui";
import { VoiceRecorder } from "@/components/admin/wa/voice-recorder";

type Msg = { id: string; direction: "in" | "out" | "note"; sender: string; kind: string; body: string | null; media_url: string | null; status: string; error: string | null; created_at: string };
type ProductOpt = { id: string; name: string; price: string; stock: number };

const time = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Conversation + composer. Refreshes every 8 s while open (admin only, never on the storefront). */
export function ChatView({ contactId, mode, messages, windowOpen, products }: { contactId: string; mode: "ai" | "manual" | "paused"; messages: Msg[]; windowOpen: boolean; products: ProductOpt[] }) {
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [tab, setTab] = useState<"reply" | "note" | "products">("reply");
  const [picked, setPicked] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const { pending, msg, run } = useAction();

  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 8000);
    return () => clearInterval(t);
  }, [router]);
  useEffect(() => end.current?.scrollIntoView({ block: "end" }), [messages.length]);

  return (
    <div className="flex min-h-0 flex-col rounded-2xl border bg-white shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3">
        <span className="text-sm font-medium text-deep">Reply mode:</span>
        {(["ai", "manual", "paused"] as const).map((m) => (
          <button
            key={m}
            type="button"
            disabled={pending || mode === m}
            onClick={() => run(() => setAiModeAction(contactId, m), m === "ai" ? "AI resumed." : m === "manual" ? "Manual mode: the AI won't reply." : "AI paused.")}
            className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold", mode === m ? "border-royal bg-royal text-white" : "bg-white text-deep hover:bg-muted")}
          >
            {m === "ai" ? <Play className="size-3.5" /> : m === "manual" ? <UserRound className="size-3.5" /> : <Pause className="size-3.5" />}
            {m === "ai" ? "AI on" : m === "manual" ? "Manual" : "Pause AI"}
          </button>
        ))}
        {!windowOpen ? <span className="ml-auto rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning">24-hour window closed: only approved templates can be sent</span> : null}
      </div>

      <div className="flex max-h-[60vh] min-h-72 flex-col gap-2 overflow-y-auto bg-[#efeae2] p-3" aria-live="polite">
        {messages.length === 0 ? <p className="m-auto text-sm text-muted-foreground">No messages yet.</p> : null}
        {messages.map((m) => (
          <div key={m.id} className={cn("flex", m.direction === "in" ? "justify-start" : m.direction === "note" ? "justify-center" : "justify-end")}>
            <div
              className={cn(
                "max-w-[85%] rounded-xl px-3 py-2 text-sm shadow-sm",
                m.direction === "in" && "bg-white",
                m.direction === "out" && (m.sender === "staff" ? "bg-[#d9fdd3]" : "bg-[#e7f3ff]"),
                m.direction === "note" && "border border-gold-200 bg-gold-50 text-xs",
              )}
            >
              <p className="mb-0.5 flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
                {m.direction === "note" ? <StickyNote className="size-3" /> : m.sender === "ai" ? <Bot className="size-3" /> : null}
                {m.direction === "in" ? "Customer" : m.direction === "note" ? "Internal note" : m.sender === "ai" ? "AI" : m.sender === "staff" ? "Staff" : m.sender === "automation" ? "Automation" : "System"}
                {m.kind !== "text" ? ` · ${m.kind}` : ""}
              </p>
              {m.media_url && m.kind === "product" ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.media_url} alt="" loading="lazy" className="mb-1 max-h-40 rounded-lg" />
              ) : null}
              {m.body ? <p className="whitespace-pre-wrap break-words">{m.body}</p> : <p className="italic text-muted-foreground">[{m.kind}]</p>}
              <p className="mt-1 text-right text-[10px] text-muted-foreground">
                {time(m.created_at)}
                {m.direction === "out" ? ` · ${m.status}` : ""}
              </p>
              {m.error ? <p className="text-[11px] text-danger">{m.error}</p> : null}
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>

      <div className="border-t p-3">
        <div className="mb-2 flex gap-1 text-xs font-semibold" role="tablist">
          {(["reply", "products", "note"] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} type="button" onClick={() => setTab(t)} className={cn("rounded-full px-3 py-1.5", tab === t ? "bg-royal-50 text-royal-700" : "text-muted-foreground hover:bg-muted")}>
              {t === "reply" ? "Reply" : t === "products" ? "Send products" : "Internal note"}
            </button>
          ))}
        </div>
        {tab === "products" ? (
          <div className="flex flex-col gap-2">
            <input className={inputCls} placeholder="Search products" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Search products" />
            <div className="max-h-48 overflow-y-auto rounded-lg border">
              {products
                .filter((p) => !filter || p.name.toLowerCase().includes(filter.toLowerCase()))
                .slice(0, 60)
                .map((p) => (
                  <label key={p.id} className="flex cursor-pointer items-center gap-2 border-b px-3 py-2 text-sm last:border-b-0 hover:bg-muted/50">
                    <input type="checkbox" checked={picked.includes(p.id)} disabled={!picked.includes(p.id) && picked.length >= 5} onChange={(e) => setPicked((l) => (e.target.checked ? [...l, p.id] : l.filter((x) => x !== p.id)))} />
                    <span className="flex-1">{p.name}</span>
                    <span className="text-xs text-muted-foreground">{p.price}{p.stock <= 0 ? " · out of stock" : ""}</span>
                  </label>
                ))}
            </div>
            <button type="button" className={btnCls} disabled={pending || !picked.length || !windowOpen} onClick={() => run(() => sendProductsAction(contactId, picked), "Product cards sent.", (r) => r.ok && setPicked([]))}>
              <Spin on={pending} /> <ImageIcon className="size-4" /> Send {picked.length || ""} product card{picked.length === 1 ? "" : "s"}
            </button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              run(() => (tab === "note" ? addNoteAction(contactId, text) : sendManualReplyAction(contactId, text)), tab === "note" ? "Note saved." : "Sent. The chat is now in manual mode.", (r) => r.ok && setText(""));
            }}
          >
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={tab === "note" ? 2000 : 4000} className={areaCls} placeholder={tab === "note" ? "Note for the team (customer never sees it)" : windowOpen ? "Type a reply to the customer" : "Window closed: the customer must message first"} aria-label={tab === "note" ? "Internal note" : "Reply"} disabled={tab === "reply" && !windowOpen} />
            <button type="submit" className={tab === "note" ? btnOutline : btnCls} disabled={pending || !text.trim() || (tab === "reply" && !windowOpen)}>
              <Spin on={pending} /> {tab === "note" ? <StickyNote className="size-4" /> : <Send className="size-4" />} {tab === "note" ? "Save note" : "Send"}
            </button>
          </form>
        )}
        {tab === "reply" ? <div className="mt-2"><VoiceRecorder contactId={contactId} disabled={!windowOpen} /></div> : null}
        <div className="mt-2"><Status msg={msg} /></div>
      </div>
    </div>
  );
}
