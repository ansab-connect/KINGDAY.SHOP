"use client";

import { useMemo, useState } from "react";
import { Plus, Star, Trash2 } from "lucide-react";
import { createCampaignTemplateAction, deleteTemplateAction, runAutomationsNowAction, saveAutomationAction, saveProductTemplateAction, sendCampaignAction } from "@/features/wa/actions";
import { buildCaption, parseCardConfig, type CardProduct, type ProductCardConfig } from "@/features/wa/product-card";
import { AUTOMATIONS, STAGE_LABEL, STAGES, type Stage } from "@/features/wa/settings";
import { areaCls, btnCls, btnOutline, Field, inputCls, Section, Spin, Status, Toggle, useAction } from "@/components/admin/wa/ui";

export type ProductTpl = { id: string; name: string; category_id: string | null; is_default: boolean; is_active: boolean; config: unknown };
type Cat = { id: string; name: string };

/** WhatsApp text formatting preview (*bold*, ~strike~). */
function WaText({ text }: { text: string }) {
  const html = text
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/\*([^*\n]+)\*/g, "<b>$1</b>")
    .replace(/~([^~\n]+)~/g, "<s>$1</s>")
    .replace(/_([^_\n]+)_/g, "<i>$1</i>");
  return <p className="whitespace-pre-wrap break-words text-[13px]" dangerouslySetInnerHTML={{ __html: html }} />;
}

export function TemplateBuilder({ templates, categories, sample }: { templates: ProductTpl[]; categories: Cat[]; sample: CardProduct | null }) {
  const [sel, setSel] = useState<string | null>(templates.find((t) => t.is_default && !t.category_id)?.id ?? templates[0]?.id ?? null);
  const current = templates.find((t) => t.id === sel);
  const [form, setForm] = useState(() => toForm(current));
  const { pending, msg, run } = useAction();
  const cfg: ProductCardConfig = useMemo(() => parseCardConfig(form.config), [form.config]);
  const up = (p: Partial<ProductCardConfig>) => setForm((f) => ({ ...f, config: { ...f.config, ...p } }));
  const preview = sample ? buildCaption(sample, cfg, "https://www.kingday.in") : "Add a product with a photo to see a preview.";

  function toForm(t?: ProductTpl) {
    return { name: t?.name ?? "New template", category_id: t?.category_id ?? "", is_default: t?.is_default ?? false, is_active: t?.is_active ?? true, config: parseCardConfig(t?.config) };
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[16rem_1fr_20rem]">
      <div className="flex flex-col gap-2">
        {templates.map((t) => (
          <button key={t.id} type="button" onClick={() => { setSel(t.id); setForm(toForm(t)); }} className={`rounded-xl border px-3 py-2 text-left text-sm ${sel === t.id ? "border-royal bg-royal-50" : "bg-white hover:bg-muted"}`}>
            <span className="flex items-center gap-1 font-medium text-deep">{t.is_default ? <Star className="size-3.5 fill-gold text-gold" /> : null}{t.name}</span>
            <span className="text-xs text-muted-foreground">{t.category_id ? categories.find((c) => c.id === t.category_id)?.name ?? "Category" : "All categories"}{t.is_active ? "" : " · off"}</span>
          </button>
        ))}
        <button type="button" className={btnOutline} onClick={() => { setSel(null); setForm(toForm()); }}><Plus className="size-4" /> New template</button>
      </div>

      <Section title={sel ? "Edit template" : "New template"} description="Product messages always use real catalogue photos, names and prices. Links are off by default.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Template name"><input className={inputCls} maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Category">
            <select className={inputCls} value={form.category_id} onChange={(e) => setForm({ ...form, category_id: e.target.value })}>
              <option value="">All categories</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Message type">
          <select className={inputCls} value={cfg.mode} onChange={(e) => up({ mode: e.target.value as ProductCardConfig["mode"], show_link: e.target.value === "image_details_link" ? cfg.show_link : false })}>
            <option value="image">1. Image only</option>
            <option value="image_details">2. Image + product details</option>
            <option value="image_details_link">3. Image + details + optional product link</option>
          </select>
        </Field>
        {cfg.mode !== "image" ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Number of features (3–4 recommended)"><input type="number" min={0} max={6} className={inputCls} value={cfg.features} onChange={(e) => up({ features: Number(e.target.value) || 0 })} /></Field>
              <Field label="Prefer these specs (comma separated)" hint="e.g. Battery, Age, Weight capacity"><input className={inputCls} value={cfg.feature_labels.join(", ")} onChange={(e) => up({ feature_labels: e.target.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 8) })} /></Field>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Toggle checked={cfg.show_mrp} onChange={(v) => up({ show_mrp: v })} label="Show MRP" />
              <Toggle checked={cfg.show_price} onChange={(v) => up({ show_price: v })} label="Show offer price" />
              <Toggle checked={cfg.show_stock} onChange={(v) => up({ show_stock: v })} label="Show stock status" />
              {cfg.mode === "image_details_link" ? <Toggle checked={cfg.show_link} onChange={(v) => up({ show_link: v })} label="Add product link" /> : null}
            </div>
            <Field label="Text above (optional)"><input className={inputCls} maxLength={200} value={cfg.header} onChange={(e) => up({ header: e.target.value })} /></Field>
            <Field label="Text below (optional)"><textarea rows={2} className={areaCls} maxLength={300} value={cfg.footer} onChange={(e) => up({ footer: e.target.value })} placeholder="e.g. Free delivery in Kozhikode 🚚" /></Field>
          </>
        ) : null}
        <div className="flex flex-wrap gap-4">
          <Toggle checked={form.is_default} onChange={(v) => setForm({ ...form, is_default: v })} label="Default for this category" />
          <Toggle checked={form.is_active} onChange={(v) => setForm({ ...form, is_active: v })} label="Active" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btnCls} disabled={pending} onClick={() => run(() => saveProductTemplateAction(sel, { ...form, category_id: form.category_id || null, config: cfg }))}><Spin on={pending} /> Save template</button>
          {sel && !current?.is_default ? <button type="button" className={btnOutline} disabled={pending} onClick={() => confirm("Delete this template?") && run(() => deleteTemplateAction(sel), "Deleted.")}><Trash2 className="size-4" /> Delete</button> : null}
          <Status msg={msg} />
        </div>
      </Section>

      <div className="rounded-2xl bg-[#efeae2] p-3">
        <p className="mb-2 text-xs font-semibold text-muted-foreground">WhatsApp preview</p>
        <div className="rounded-xl bg-white p-1.5 shadow-sm">
          {sample?.images[0] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={sample.images[0].src} alt="" className="aspect-square w-full rounded-lg object-cover" />
          ) : <div className="grid aspect-square place-items-center rounded-lg bg-muted text-xs text-muted-foreground">Product photo</div>}
          <div className="p-1.5"><WaText text={preview} /></div>
        </div>
      </div>
    </div>
  );
}

export type AutomationTpl = { id: string; name: string; automation: string; is_active: boolean; body: string | null; config: { delay_hours?: number }; meta_template_name: string | null; meta_language: string };

export function AutomationList({ items, products }: { items: AutomationTpl[]; products: { id: string; name: string }[] }) {
  const runNow = useAction();
  const create = useAction();
  const missing = AUTOMATIONS.filter((a) => !items.some((i) => i.automation === a.key));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btnOutline} disabled={runNow.pending} onClick={() => runNow.run(async () => { const r = await runAutomationsNowAction(); return r.ok ? { ok: true } : r; }, "Checked. Due messages were sent (see System Logs / chats).")}><Spin on={runNow.pending} /> Run automations now</button>
        {missing.map((m) => <button key={m.key} type="button" className={btnOutline} disabled={create.pending} onClick={() => create.run(() => createCampaignTemplateAction(m.key), "Added.")}><Plus className="size-4" /> {m.label}</button>)}
        <Status msg={runNow.msg ?? create.msg} />
      </div>
      {items.map((t) => <AutomationEditor key={t.id} t={t} />)}
      <CampaignForm templates={items.filter((i) => i.automation === "new_product" || i.automation === "special_offer")} products={products} />
    </div>
  );
}

function AutomationEditor({ t }: { t: AutomationTpl }) {
  const [f, setF] = useState({ is_active: t.is_active, body: t.body ?? "", meta_template_name: t.meta_template_name ?? "", meta_language: t.meta_language, delay_hours: t.config.delay_hours ?? 0 });
  const { pending, msg, run } = useAction();
  const label = AUTOMATIONS.find((a) => a.key === t.automation)?.label ?? t.name;
  const campaign = t.automation === "new_product" || t.automation === "special_offer";
  return (
    <Section title={label} description={campaign ? "Sent only when you start a campaign below." : "Sent automatically when the condition is met (once per customer per event). Stops after purchase or STOP."}>
      <Toggle checked={f.is_active} onChange={(v) => setF({ ...f, is_active: v })} label="Active" />
      <Field label="Message" hint="Placeholders: {name} {product} {price} {order} {offer}"><textarea rows={2} maxLength={1024} className={areaCls} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
      <div className="grid gap-3 sm:grid-cols-3">
        {!campaign ? <Field label="Send after (hours)"><input type="number" min={0} className={inputCls} value={f.delay_hours} onChange={(e) => setF({ ...f, delay_hours: Number(e.target.value) || 0 })} /></Field> : null}
        <Field label="Approved Meta template name" hint="Needed when the customer's last message is older than 24 h. Its variables must follow the placeholders in order."><input className={inputCls} value={f.meta_template_name} onChange={(e) => setF({ ...f, meta_template_name: e.target.value.trim() })} /></Field>
        <Field label="Template language"><input className={inputCls} value={f.meta_language} onChange={(e) => setF({ ...f, meta_language: e.target.value.trim() })} /></Field>
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className={btnCls} disabled={pending} onClick={() => run(() => saveAutomationAction(t.id, f))}><Spin on={pending} /> Save</button>
        <Status msg={msg} />
      </div>
    </Section>
  );
}

const AUDIENCES: { label: string; stages: Stage[]; skip_billed?: boolean }[] = [
  { label: "All leads", stages: [...STAGES] },
  { label: "Not bought yet", stages: STAGES.filter((s) => s !== "converted"), skip_billed: true },
  { label: "Hot + Ready", stages: ["hot", "ready"], skip_billed: true },
  { label: "Lost leads (win back)", stages: ["lost"] },
  { label: "Bought before (repeat)", stages: ["converted"] },
];

function Audience({ f, setF, products }: { f: { stages: Stage[]; skip_billed: boolean; interest_product: string }; setF: (p: Partial<{ stages: Stage[]; skip_billed: boolean; interest_product: string }>) => void; products: { id: string; name: string }[] }) {
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {AUDIENCES.map((a) => (
          <button key={a.label} type="button" className="rounded-full border bg-white px-3 py-1 text-xs font-semibold hover:bg-muted" onClick={() => setF({ stages: a.stages, skip_billed: Boolean(a.skip_billed) })}>{a.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        {STAGES.map((s) => <Toggle key={s} checked={f.stages.includes(s)} onChange={(v) => setF({ stages: v ? [...f.stages, s] : f.stages.filter((x) => x !== s) })} label={STAGE_LABEL[s]} />)}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Only customers who asked about">
          <select className={inputCls} value={f.interest_product} onChange={(e) => setF({ interest_product: e.target.value })}>
            <option value="">Any product</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </Field>
        <div className="pt-6"><Toggle checked={f.skip_billed} onChange={(v) => setF({ skip_billed: v })} label="Skip customers who already have a bill / paid order" /></div>
      </div>
    </>
  );
}

function CampaignForm({ templates, products }: { templates: AutomationTpl[]; products: { id: string; name: string }[] }) {
  const [f, setF] = useState({ template_id: templates[0]?.id ?? "", stages: ["interested", "hot", "follow_up"] as Stage[], product_id: "", offer: "", limit: 200, skip_billed: true, interest_product: "" });
  const [t, setT] = useState({ text: "", stages: [...STAGES] as Stage[], limit: 200, skip_billed: false, interest_product: "" });
  const { pending, msg, run } = useAction();
  const text = useAction();
  return (
    <>
      {templates.length ? (
        <Section title="Broadcast campaign (approved template)" description="New product / special offer to any lead group — all leads combined, not bought yet, lost leads… Customers who sent STOP are never included. Uses the approved Meta template; sent slowly in the background.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Campaign">
              <select className={inputCls} value={f.template_id} onChange={(e) => setF({ ...f, template_id: e.target.value })}>
                {templates.map((x) => <option key={x.id} value={x.id}>{AUTOMATIONS.find((a) => a.key === x.automation)?.label}</option>)}
              </select>
            </Field>
            <Field label="Product (for {product} / {price})">
              <select className={inputCls} value={f.product_id} onChange={(e) => setF({ ...f, product_id: e.target.value })}>
                <option value="">None</option>
                {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Offer text (for {offer})"><input className={inputCls} maxLength={300} value={f.offer} onChange={(e) => setF({ ...f, offer: e.target.value })} /></Field>
            <Field label="Max customers"><input type="number" min={1} max={1000} className={inputCls} value={f.limit} onChange={(e) => setF({ ...f, limit: Number(e.target.value) || 1 })} /></Field>
          </div>
          <Audience f={f} setF={(p) => setF({ ...f, ...p })} products={products} />
          <div className="flex items-center gap-3">
            <button type="button" className={btnCls} disabled={pending || !f.stages.length} onClick={() => confirm("Send this campaign now?") && run(async () => { const r = await sendCampaignAction({ ...f, product_id: f.product_id || null, interest_product: f.interest_product || null }); return r.ok ? { ok: true } : r; }, "Campaign queued.")}><Spin on={pending} /> Send campaign</button>
            <Status msg={msg} />
          </div>
        </Section>
      ) : null}
      <Section title="Quick broadcast (free text)" description="Any text, no template needed — but WhatsApp allows it ONLY to customers who messaged in the last 24 hours. Use {name} for the customer's name.">
        <Field label="Message"><textarea rows={3} maxLength={1000} className={areaCls} value={t.text} onChange={(e) => setT({ ...t, text: e.target.value })} placeholder="Hi {name}, today only: free helmet with every scooter! 🛵" /></Field>
        <Audience f={t} setF={(p) => setT({ ...t, ...p })} products={products} />
        <div className="flex items-center gap-3">
          <button type="button" className={btnCls} disabled={text.pending || !t.text.trim() || !t.stages.length} onClick={() => confirm("Send this broadcast now?") && text.run(async () => { const r = await sendCampaignAction({ ...t, template_id: null, product_id: null, interest_product: t.interest_product || null }); return r.ok ? { ok: true } : r; }, "Broadcast queued.")}><Spin on={text.pending} /> Send broadcast</button>
          <Status msg={text.msg} />
        </div>
      </Section>
    </>
  );
}
