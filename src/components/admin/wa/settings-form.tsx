"use client";

import { useState } from "react";
import { checkConnectionAction, saveAiSettingsAction, sendTestReportAction } from "@/features/wa/actions";
import type { AiSettings } from "@/features/wa/settings";
import { areaCls, btnCls, btnOutline, Field, inputCls, Section, Spin, Status, Toggle, useAction } from "@/components/admin/wa/ui";

type Part = "agent" | "main_number" | "automations" | "orders";

/** One form for the ai.settings row; `part` picks which sections the page shows. */
export function AiSettingsForm({ initial, part }: { initial: AiSettings; part: Part }) {
  const [s, setS] = useState(initial);
  const { pending, msg, run } = useAction();
  const test = useAction();
  const up = <K extends keyof AiSettings>(k: K, p: Partial<AiSettings[K]>) => setS((x) => ({ ...x, [k]: { ...x[k], ...p } }));

  return (
    <div className="flex flex-col gap-4">
      {part === "agent" ? (
        <>
          <Section title="AI agent" description="Text replies by default. The AI answers only from your catalogue, Training Center knowledge and the store info below.">
            <Toggle checked={s.agent.enabled} onChange={(v) => up("agent", { enabled: v })} label="AI replies ON" hint="Off = messages are saved in the Inbox and your team replies by hand." />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Assistant name"><input className={inputCls} maxLength={40} value={s.agent.name} onChange={(e) => up("agent", { name: e.target.value })} /></Field>
              <Field label="AI model (blank = default free Gemini)" hint="e.g. gemini-flash-lite-latest"><input className={inputCls} maxLength={80} value={s.agent.model} onChange={(e) => up("agent", { model: e.target.value })} /></Field>
              <Field label="Max product photos per reply"><input type="number" min={0} max={5} className={inputCls} value={s.agent.max_products_per_reply} onChange={(e) => up("agent", { max_products_per_reply: Number(e.target.value) || 0 })} /></Field>
              <Field label="Daily AI call limit" hint="Protects the free tier. Over the limit, customers get the fallback message."><input type="number" min={10} className={inputCls} value={s.agent.daily_ai_limit} onChange={(e) => up("agent", { daily_ai_limit: Number(e.target.value) || 10 })} /></Field>
            </div>
            <Field label="Sales style / extra instructions" hint="e.g. Always ask the child's age first. Mention free delivery in Kozhikode."><textarea rows={3} className={areaCls} maxLength={1500} value={s.agent.persona} onChange={(e) => up("agent", { persona: e.target.value })} /></Field>
            <Field label="Greeting for a new chat (blank = built-in EN / Malayalam / Manglish)"><textarea rows={2} className={areaCls} maxLength={500} value={s.agent.greeting} onChange={(e) => up("agent", { greeting: e.target.value })} /></Field>
            <Field label="Fallback message (AI unavailable)"><textarea rows={2} className={areaCls} maxLength={500} value={s.agent.fallback} onChange={(e) => up("agent", { fallback: e.target.value })} /></Field>
            <Field label="Human handover message"><textarea rows={2} className={areaCls} maxLength={500} value={s.agent.handover_message} onChange={(e) => up("agent", { handover_message: e.target.value })} /></Field>
            <Toggle checked={s.agent.read_receipts} onChange={(v) => up("agent", { read_receipts: v })} label="Show blue ticks (mark customer messages read)" />
            <Toggle checked={s.voice.enabled} onChange={(v) => setS((x) => ({ ...x, voice: { enabled: v } }))} label="Voice replies (OFF by default)" hint="Works only when a free self-hosted voice server is set in VOICE_TTS_URL. Text is always sent too." />
          </Section>
          <Section title="Storage (keep the database small)" description="Old chat lines are deleted automatically. The customer's name, number, stage, interests, conversation summary, orders and bills are always kept.">
            <Field label="Keep chat messages for (days)" hint="20–730. Older chat lines are deleted; the customer, lead summary, notes and orders stay."><input type="number" min={20} max={730} className={inputCls} value={s.storage.message_days} onChange={(e) => setS((x) => ({ ...x, storage: { message_days: Number(e.target.value) || 20 } }))} /></Field>
          </Section>
          <Section title="Store information for the AI" description="Facts the AI may quote. Leave blank what you don't want it to talk about.">
            <Field label="About KING DAY"><textarea rows={3} className={areaCls} maxLength={3000} value={s.business.about} onChange={(e) => up("business", { about: e.target.value })} /></Field>
            <Field label="Delivery"><textarea rows={2} className={areaCls} maxLength={2000} value={s.business.delivery} onChange={(e) => up("business", { delivery: e.target.value })} /></Field>
            <Field label="Warranty"><textarea rows={2} className={areaCls} maxLength={2000} value={s.business.warranty} onChange={(e) => up("business", { warranty: e.target.value })} /></Field>
            <Field label="EMI"><textarea rows={2} className={areaCls} maxLength={2000} value={s.business.emi} onChange={(e) => up("business", { emi: e.target.value })} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Opening hours"><input className={inputCls} maxLength={300} value={s.business.hours} onChange={(e) => up("business", { hours: e.target.value })} /></Field>
              <Field label="Shop address"><input className={inputCls} maxLength={500} value={s.business.address} onChange={(e) => up("business", { address: e.target.value })} /></Field>
            </div>
          </Section>
        </>
      ) : null}

      {part === "main_number" ? (
        <Section title="Main business number" description="Interested, Hot and Ready-to-Buy leads are reported here from the AI number. Never for ordinary enquiries; never twice for the same level.">
          <Toggle checked={s.main_number.enabled} onChange={(v) => up("main_number", { enabled: v })} label="Send lead reports" />
          <Field label="Main WhatsApp number (with country code)" hint="e.g. 919495902904"><input className={inputCls} inputMode="numeric" value={s.main_number.number} onChange={(e) => up("main_number", { number: e.target.value.replace(/\D/g, "") })} /></Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Toggle checked={s.main_number.notify_interested} onChange={(v) => up("main_number", { notify_interested: v })} label="Interested Lead (Normal)" />
            <Toggle checked={s.main_number.notify_hot} onChange={(v) => up("main_number", { notify_hot: v })} label="Hot Lead (High)" />
            <Toggle checked={s.main_number.notify_ready} onChange={(v) => up("main_number", { notify_ready: v })} label="Ready to Buy (Immediate)" />
            <Toggle checked={s.main_number.notify_handover} onChange={(v) => up("main_number", { notify_handover: v })} label="Customer asks for a person" />
          </div>
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <Field label="Approved report template name (recommended)" hint="WhatsApp only allows free text if the main number messaged the AI number in the last 24 h. A 'utility' template with 5 body variables makes reports always arrive."><input className={inputCls} value={s.main_number.template} onChange={(e) => up("main_number", { template: e.target.value.trim() })} placeholder="kingday_lead_alert" /></Field>
            <Field label="Language"><input className={inputCls} value={s.main_number.template_language} onChange={(e) => up("main_number", { template_language: e.target.value.trim() })} /></Field>
          </div>
          <div>
            <button type="button" className={btnOutline} disabled={test.pending} onClick={() => test.run(async () => { const r = await sendTestReportAction(); return r.ok ? { ok: true } : r; }, "Test report sent to the main number.")}>
              <Spin on={test.pending} /> Send a test report
            </button>
            <div className="mt-2"><Status msg={test.msg} /></div>
          </div>
        </Section>
      ) : null}

      {part === "orders" ? (
        <Section title="AI orders with UPI QR" description="Items up to the limit: the AI takes the order on WhatsApp (name + address + pincode), sends a UPI QR with the exact amount and asks for the payment screenshot. Bigger items go to your team.">
          <Toggle checked={s.orders.enabled} onChange={(v) => up("orders", { enabled: v })} label="AI can take orders" hint="Needs a UPI ID below." />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Shop UPI ID" hint="e.g. kingday@okaxis — the QR pays this ID"><input className={inputCls} value={s.orders.upi_id} onChange={(e) => up("orders", { upi_id: e.target.value.trim() })} placeholder="name@bank" /></Field>
            <Field label="Payee name (shown in GPay)"><input className={inputCls} maxLength={60} value={s.orders.payee_name} onChange={(e) => up("orders", { payee_name: e.target.value })} /></Field>
            <Field label="AI order limit (₹)" hint="Products up to this price can be ordered by the AI"><input type="number" min={100} className={inputCls} value={s.orders.max_price_rupees} onChange={(e) => up("orders", { max_price_rupees: Number(e.target.value) || 100 })} /></Field>
            <Field label="Delivery charge (₹, 0 = free)"><input type="number" min={0} className={inputCls} value={s.orders.shipping_rupees} onChange={(e) => up("orders", { shipping_rupees: Number(e.target.value) || 0 })} /></Field>
            <Field label="Free delivery below (₹)" hint="Products cheaper than this ship free; 0 = charge always"><input type="number" min={0} className={inputCls} value={s.orders.free_below_rupees} onChange={(e) => up("orders", { free_below_rupees: Number(e.target.value) || 0 })} /></Field>
          </div>
          <Field label="Delivery / order note (sent with the order messages)" hint="e.g. 🚚 All Kerala FREE delivery · 3–5 days"><textarea rows={2} className={areaCls} maxLength={300} value={s.orders.note} onChange={(e) => up("orders", { note: e.target.value })} /></Field>
        </Section>
      ) : null}

      {part === "automations" ? (
        <Section title="Automation switch" description="Nothing is sent automatically until this is on and each automation below is switched on.">
          <Toggle checked={s.automations.enabled} onChange={(v) => up("automations", { enabled: v })} label="Automations ON" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Quiet hours start (IST, 0–23)"><input type="number" min={0} max={23} className={inputCls} value={s.automations.quiet_start} onChange={(e) => up("automations", { quiet_start: Number(e.target.value) })} /></Field>
            <Field label="Quiet hours end (IST, 0–23)"><input type="number" min={0} max={23} className={inputCls} value={s.automations.quiet_end} onChange={(e) => up("automations", { quiet_end: Number(e.target.value) })} /></Field>
          </div>
        </Section>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btnCls} disabled={pending} onClick={() => run(() => saveAiSettingsAction(s))}>
          <Spin on={pending} /> Save settings
        </button>
        <Status msg={msg} />
      </div>
    </div>
  );
}

export function ConnectionCheck() {
  const [info, setInfo] = useState<string | null>(null);
  const { pending, run, msg } = useAction();
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className={btnOutline}
        disabled={pending}
        onClick={() =>
          run(async () => {
            const r = await checkConnectionAction();
            if (!r.ok) return r;
            const d = r.data!;
            if (!d.ok) return { ok: false, error: d.error };
            setInfo(`${d.verifiedName} · ${d.displayNumber} · status ${d.status} · quality ${d.quality}${d.throughput ? ` · ${d.throughput}` : ""}`);
            return { ok: true };
          }, "Connected to WhatsApp Cloud API.")
        }
      >
        <Spin on={pending} /> Check WhatsApp connection
      </button>
      {info ? <p className="text-sm text-deep">{info}</p> : null}
      <Status msg={msg} />
    </div>
  );
}
