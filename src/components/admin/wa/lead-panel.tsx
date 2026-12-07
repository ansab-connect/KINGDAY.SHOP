"use client";

import { useState } from "react";
import { markLostAction, markSaleAction, updateLeadAction } from "@/features/wa/actions";
import { STAGE_LABEL, STAGES, type Stage } from "@/features/wa/settings";
import { areaCls, btnCls, btnDanger, btnOutline, Field, inputCls, Spin, Status, Toggle, useAction } from "@/components/admin/wa/ui";

type Lead = {
  id: string; name: string | null; location: string | null; stage: Stage; score: number; score_locked: boolean;
  assigned_to: string | null; follow_up_at: string | null; follow_up_note: string | null;
};

const toLocal = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

/** Lead details staff can change: name, location, stage, score, owner, follow-up, sale / lost. */
export function LeadPanel({ lead, staff }: { lead: Lead; staff: { id: string; name: string }[] }) {
  const [f, setF] = useState({
    name: lead.name ?? "",
    location: lead.location ?? "",
    stage: lead.stage,
    score: lead.score,
    score_locked: lead.score_locked,
    assigned_to: lead.assigned_to ?? "",
    follow_up_at: toLocal(lead.follow_up_at),
    follow_up_note: lead.follow_up_note ?? "",
  });
  const [sale, setSale] = useState({ amount: "", note: "", order_number: "" });
  const [lost, setLost] = useState("");
  const { pending, msg, run } = useAction();
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 rounded-2xl border bg-white p-4 shadow-card">
        <h2 className="font-heading font-semibold text-deep">Lead</h2>
        <Field label="Customer name"><input className={inputCls} value={f.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Location"><input className={inputCls} value={f.location} maxLength={160} onChange={(e) => set({ location: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Lead category">
            <select className={inputCls} value={f.stage} onChange={(e) => set({ stage: e.target.value as Stage })}>
              {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
            </select>
          </Field>
          <Field label="Lead score (0–100)"><input type="number" min={0} max={100} className={inputCls} value={f.score} onChange={(e) => set({ score: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} /></Field>
        </div>
        <Toggle checked={f.score_locked} onChange={(v) => set({ score_locked: v })} label="Lock category & score" hint="When locked, the AI stops changing them." />
        <Field label="Assigned to">
          <select className={inputCls} value={f.assigned_to} onChange={(e) => set({ assigned_to: e.target.value })}>
            <option value="">Nobody</option>
            {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <Field label="Follow-up on"><input type="datetime-local" className={inputCls} value={f.follow_up_at} onChange={(e) => set({ follow_up_at: e.target.value })} /></Field>
        <Field label="Follow-up note"><input className={inputCls} value={f.follow_up_note} maxLength={500} onChange={(e) => set({ follow_up_note: e.target.value })} /></Field>
        <button
          type="button"
          className={btnCls}
          disabled={pending}
          onClick={() =>
            run(() =>
              updateLeadAction(lead.id, {
                name: f.name.trim() || null,
                location: f.location.trim() || null,
                ...(f.stage !== lead.stage ? { stage: f.stage } : {}),
                ...(f.score !== lead.score ? { score: f.score } : {}),
                score_locked: f.score_locked,
                assigned_to: f.assigned_to || null,
                follow_up_at: f.follow_up_at ? new Date(f.follow_up_at).toISOString() : null,
                follow_up_note: f.follow_up_note.trim() || null,
              }),
            )
          }
        >
          <Spin on={pending} /> Save lead
        </button>
      </div>

      <div className="grid gap-3 rounded-2xl border bg-white p-4 shadow-card">
        <h2 className="font-heading font-semibold text-deep">Sale</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)"><input type="number" min={0} className={inputCls} value={sale.amount} onChange={(e) => setSale({ ...sale, amount: e.target.value })} /></Field>
          <Field label="Order no. (optional)"><input className={inputCls} placeholder="KD001234" value={sale.order_number} onChange={(e) => setSale({ ...sale, order_number: e.target.value })} /></Field>
        </div>
        <Field label="Sale details"><textarea rows={2} className={areaCls} maxLength={1000} value={sale.note} onChange={(e) => setSale({ ...sale, note: e.target.value })} /></Field>
        <button type="button" className={btnOutline} disabled={pending || !sale.amount} onClick={() => run(() => markSaleAction(lead.id, { amount: Number(sale.amount), note: sale.note, order_number: sale.order_number }), "Sale recorded. Reminders stopped.")}>
          <Spin on={pending} /> Mark sale completed
        </button>
        <Field label="Lost reason"><input className={inputCls} maxLength={300} value={lost} onChange={(e) => setLost(e.target.value)} placeholder="e.g. bought elsewhere, price" /></Field>
        <button type="button" className={btnDanger} disabled={pending} onClick={() => run(() => markLostAction(lead.id, lost), "Marked lost.")}>Mark lost</button>
      </div>
      <Status msg={msg} />
    </div>
  );
}
