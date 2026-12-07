"use client";

import { useState } from "react";
import { History, Pencil, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import { correctAnswerAction, deleteKnowledgeAction, importKnowledgeAction, restoreKnowledgeAction, saveKnowledgeAction, testAiAction } from "@/features/wa/actions";
import { KNOWLEDGE_KINDS, KNOWLEDGE_MODULES, MODULE_LABEL, type KnowledgeKind, type KnowledgeModule } from "@/features/wa/settings";
import { areaCls, btnCls, btnOutline, Field, inputCls, Section, Spin, Status, Toggle, useAction } from "@/components/admin/wa/ui";

export type Knowledge = { id: string; kind: KnowledgeKind; module: KnowledgeModule; title: string; question: string | null; content: string; is_active: boolean; always_include: boolean; version: number; source: string | null; updated_at: string };
export type Version = { id: string; knowledge_id: string; version: number; title: string; content: string; changed_at: string };

const KIND_LABEL: Record<KnowledgeKind, string> = {
  business: "Business info", product: "Product info", pricing: "Pricing", warranty: "Warranty policy", delivery: "Delivery policy",
  emi: "EMI info", faq: "FAQ", instruction: "Custom instruction (always used)", correction: "Approved correction", document: "Document",
};

const blank = { kind: "faq" as KnowledgeKind, module: "general" as KnowledgeModule, title: "", question: "", content: "", is_active: true, always_include: false };

export function KnowledgeEditor({ items: all, versions, productCounts = {} }: { items: Knowledge[]; versions: Version[]; productCounts?: Partial<Record<KnowledgeModule, number>> }) {
  const [edit, setEdit] = useState<{ id: string | null; v: typeof blank } | null>(null);
  const [mod, setMod] = useState<KnowledgeModule | "all">("all");
  const items = mod === "all" ? all : all.filter((k) => (k.module ?? "general") === mod);
  const [showHist, setShowHist] = useState<string | null>(null);
  const { pending, msg, run } = useAction();

  return (
    <Section title="Knowledge by module" description="Train the AI module by module. Pick a module (Jeep / Car, Scooter, Bike, Toys, Cycles or General) and add what staff would tell a customer about that section: features to highlight, how to choose by age, common questions, selling points. When a customer asks about a section, ALL active entries of that module are used. Imported entries start inactive so you can check them first.">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Modules">
        {(["all", ...KNOWLEDGE_MODULES] as const).map((m) => {
          const n = m === "all" ? all.length : all.filter((k) => (k.module ?? "general") === m).length;
          return (
            <button key={m} type="button" role="tab" aria-selected={mod === m} onClick={() => setMod(m)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${mod === m ? "border-royal bg-royal text-white" : "bg-white hover:bg-muted"}`}>
              {m === "all" ? "All modules" : MODULE_LABEL[m]} · {n}{m !== "all" && m !== "general" && productCounts[m] !== undefined ? ` · ${productCounts[m]} products` : ""}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnCls} onClick={() => setEdit({ id: null, v: { ...blank, module: mod === "all" ? "general" : mod } })}><Plus className="size-4" /> Add knowledge{mod !== "all" ? ` to ${MODULE_LABEL[mod]}` : ""}</button>
      </div>
      {edit ? (
        <form
          className="grid gap-3 rounded-xl border bg-muted/30 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveKnowledgeAction(edit.id, { ...edit.v, question: edit.v.question || null }), "Saved.", (r) => r.ok && setEdit(null));
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Module">
              <select className={inputCls} value={edit.v.module} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, module: e.target.value as KnowledgeModule } })}>
                {KNOWLEDGE_MODULES.map((m) => <option key={m} value={m}>{MODULE_LABEL[m]}</option>)}
              </select>
            </Field>
            <Field label="Type">
              <select className={inputCls} value={edit.v.kind} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, kind: e.target.value as KnowledgeKind } })}>
                {KNOWLEDGE_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
              </select>
            </Field>
            <Field label="Title"><input required minLength={2} maxLength={200} className={inputCls} value={edit.v.title} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, title: e.target.value } })} /></Field>
          </div>
          <Field label="Customer question (optional)" hint="How customers ask it, in any language — helps the AI find this entry."><input maxLength={1000} className={inputCls} value={edit.v.question} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, question: e.target.value } })} /></Field>
          <Field label="Answer / facts"><textarea required rows={5} maxLength={20000} className={areaCls} value={edit.v.content} onChange={(e) => setEdit({ ...edit, v: { ...edit.v, content: e.target.value } })} /></Field>
          <div className="flex flex-wrap gap-4">
            <Toggle checked={edit.v.is_active} onChange={(v) => setEdit({ ...edit, v: { ...edit.v, is_active: v } })} label="Active" />
            <Toggle checked={edit.v.always_include || edit.v.kind === "instruction"} onChange={(v) => setEdit({ ...edit, v: { ...edit.v, always_include: v } })} label="Always send to the AI" hint="Use for short, important rules only (costs tokens on every reply)." />
          </div>
          <div className="flex gap-2">
            <button className={btnCls} disabled={pending}><Spin on={pending} /> Save</button>
            <button type="button" className={btnOutline} onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </form>
      ) : null}
      <Status msg={msg} />
      <ul className="divide-y rounded-xl border">
        {items.length === 0 ? <li className="p-4 text-sm text-muted-foreground">{mod === "all" ? "No knowledge yet. Add delivery, warranty and EMI policies first." : `Nothing in ${MODULE_LABEL[mod]} yet. Add what a customer should know about this section.`}</li> : null}
        {items.map((k) => (
          <li key={k.id} className="flex flex-col gap-1 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-deep/5 px-2 py-0.5 text-[11px] font-semibold text-deep">{MODULE_LABEL[k.module ?? "general"]}</span>
              <span className="rounded-full bg-royal-50 px-2 py-0.5 text-[11px] font-semibold text-royal-700">{KIND_LABEL[k.kind]}</span>
              {!k.is_active ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Inactive</span> : null}
              {k.always_include ? <span className="rounded-full bg-gold-50 px-2 py-0.5 text-[11px] font-semibold text-gold-700">Always used</span> : null}
              <span className="font-medium text-deep">{k.title}</span>
              <span className="text-xs text-muted-foreground">v{k.version}{k.source ? ` · ${k.source}` : ""}</span>
              <span className="ml-auto flex gap-1">
                <button type="button" aria-label="Edit" className="rounded-lg p-1.5 hover:bg-muted" onClick={() => setEdit({ id: k.id, v: { kind: k.kind, module: k.module ?? "general", title: k.title, question: k.question ?? "", content: k.content, is_active: k.is_active, always_include: k.always_include } })}><Pencil className="size-4" /></button>
                <button type="button" aria-label="Version history" className="rounded-lg p-1.5 hover:bg-muted" onClick={() => setShowHist(showHist === k.id ? null : k.id)}><History className="size-4" /></button>
                <button type="button" aria-label="Delete" className="rounded-lg p-1.5 text-danger hover:bg-danger-soft" onClick={() => confirm(`Delete "${k.title}"?`) && run(() => deleteKnowledgeAction(k.id), "Deleted.")}><Trash2 className="size-4" /></button>
              </span>
            </div>
            {k.question ? <p className="text-xs text-muted-foreground">Q: {k.question}</p> : null}
            <p className="line-clamp-3 whitespace-pre-wrap text-sm">{k.content}</p>
            {showHist === k.id ? (
              <div className="mt-1 rounded-lg border bg-muted/30 p-2">
                {versions.filter((v) => v.knowledge_id === k.id).length === 0 ? <p className="text-xs text-muted-foreground">No earlier versions.</p> : null}
                {versions.filter((v) => v.knowledge_id === k.id).map((v) => (
                  <div key={v.id} className="flex items-start gap-2 border-b py-1.5 text-xs last:border-b-0">
                    <span className="font-semibold">v{v.version}</span>
                    <span className="flex-1 whitespace-pre-wrap">{v.content.slice(0, 300)}</span>
                    <button type="button" className="inline-flex items-center gap-1 rounded-md border px-2 py-1 font-semibold hover:bg-white" onClick={() => run(() => restoreKnowledgeAction(v.id), `Restored v${v.version}.`)}><RotateCcw className="size-3" /> Restore</button>
                  </div>
                ))}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function KnowledgeImport() {
  const { pending, msg, run } = useAction();
  return (
    <Section title="Upload PDF / Excel" description="Excel or CSV: first row with Question + Answer (or Title + Content) columns. PDF: text is read by the free AI. Text files: one entry per paragraph.">
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          run(async () => {
            const r = await importKnowledgeAction(fd);
            return r.ok ? { ok: true } : r;
          }, "Imported as inactive entries — review and switch them on.");
        }}
      >
        <Field label="File" className="flex-1"><input name="file" type="file" required accept=".pdf,.xlsx,.csv,.txt,.md" className="text-sm" /></Field>
        <Field label="Module">
          <select name="module" className={inputCls} defaultValue="general">
            {KNOWLEDGE_MODULES.map((m) => <option key={m} value={m}>{MODULE_LABEL[m]}</option>)}
          </select>
        </Field>
        <Field label="Type">
          <select name="kind" className={inputCls} defaultValue="faq">
            {KNOWLEDGE_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
        </Field>
        <button className={btnOutline} disabled={pending}><Spin on={pending} /><Upload className="size-4" /> Import</button>
      </form>
      <Status msg={msg} />
    </Section>
  );
}

export function TestAi() {
  const [q, setQ] = useState("");
  const [out, setOut] = useState<null | { reply: string; language: string; intent: string | null; products: { key: string; name: string; shown: boolean }[]; knowledge: string; tokensIn: number; tokensOut: number; error?: string }>(null);
  const [fix, setFix] = useState("");
  const { pending, msg, run } = useAction();
  const save = useAction();
  return (
    <Section title="Test AI" description="Ask like a customer (English, Malayalam or Manglish). Nothing is sent to anyone. If the answer is wrong, type the right one and save it as a correction.">
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const r = await testAiAction(q);
            if (r.ok) setOut(r.data!);
            return r.ok ? (r.data!.error ? { ok: false, error: r.data!.error } : { ok: true }) : r;
          }, "Answered.");
        }}
      >
        <input className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. 4 vayassulla kunjinu jeep undo? budget 15000" maxLength={1000} />
        <button className={btnCls} disabled={pending || !q.trim()}><Spin on={pending} /> Test</button>
      </form>
      <Status msg={msg} />
      {out && !out.error ? (
        <div className="grid gap-2 rounded-xl border bg-muted/30 p-3 text-sm">
          <p className="whitespace-pre-wrap rounded-lg bg-[#e7f3ff] p-2">{out.reply || "(empty reply)"}</p>
          <p className="text-xs text-muted-foreground">Language {out.language} · intent {out.intent ?? "-"} · tokens {out.tokensIn} in / {out.tokensOut} out</p>
          <p className="text-xs"><b>Products it could use:</b> {out.products.length ? out.products.map((p) => `${p.key} ${p.name}${p.shown ? " (photo sent)" : ""}`).join(", ") : "none matched"}</p>
          <details className="text-xs"><summary className="cursor-pointer font-semibold">Knowledge it used</summary><pre className="mt-1 whitespace-pre-wrap">{out.knowledge || "none"}</pre></details>
          <Field label="Correct answer (saved as approved knowledge)"><textarea rows={2} className={areaCls} value={fix} onChange={(e) => setFix(e.target.value)} /></Field>
          <div className="flex items-center gap-3">
            <button type="button" className={btnOutline} disabled={save.pending || !fix.trim()} onClick={() => save.run(() => correctAnswerAction(q, fix), "Correction saved — the AI will use it.", (r) => r.ok && setFix(""))}><Spin on={save.pending} /> Save correction</button>
            <Status msg={save.msg} />
          </div>
        </div>
      ) : null}
    </Section>
  );
}

/** Review AI mistakes: recent AI replies, each with a "correct this" box. */
export function ReviewReplies({ rows }: { rows: { id: string; question: string; reply: string; at: string; contactId: string }[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [fix, setFix] = useState("");
  const { pending, msg, run } = useAction();
  return (
    <Section title="Review AI answers" description="Latest AI replies to customers. Correct any wrong answer; the correction is used from the next message.">
      {rows.length === 0 ? <p className="text-sm text-muted-foreground">No AI replies yet.</p> : null}
      <ul className="divide-y rounded-xl border">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-1 p-3 text-sm">
            <p className="text-xs text-muted-foreground">{new Date(r.at).toLocaleString("en-IN")} · <a className="underline" href={`/admin/ai-management/inbox/${r.contactId}`}>open chat</a></p>
            <p><b>Customer:</b> {r.question || "-"}</p>
            <p><b>AI:</b> {r.reply}</p>
            {open === r.id ? (
              <div className="flex flex-col gap-2 sm:flex-row">
                <textarea rows={2} className={areaCls} value={fix} onChange={(e) => setFix(e.target.value)} placeholder="The correct answer" />
                <button type="button" className={btnCls} disabled={pending || !fix.trim()} onClick={() => run(() => correctAnswerAction(r.question, fix, r.id), "Correction saved.", (x) => x.ok && (setOpen(null), setFix("")))}><Spin on={pending} /> Save</button>
              </div>
            ) : (
              <button type="button" className="w-fit text-xs font-semibold text-royal hover:underline" onClick={() => { setOpen(r.id); setFix(""); }}>Correct this answer</button>
            )}
          </li>
        ))}
      </ul>
      <Status msg={msg} />
    </Section>
  );
}

