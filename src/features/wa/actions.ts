"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Action } from "@/features/auth/permissions";
import { assertCan } from "@/features/auth/session";
import { getAllProducts } from "@/features/catalog/queries";
import { dryRun, sendProductCards } from "@/features/wa/agent";
import { scanAutomations } from "@/features/wa/automations";
import { runJobs } from "@/features/wa/jobs";
import { productCardConfig } from "@/features/wa/product-card";
import { AI_SETTINGS_KEY, aiSettingsSchema, AUTOMATIONS, KNOWLEDGE_KINDS, MODULE_KEY, STAGES } from "@/features/wa/settings";
import { hintFromText } from "@/features/wa/product-match";
import { inServiceWindow, loadSettings, log, queueJob, saveOutgoing, type Contact } from "@/features/wa/store";
import { extractJson, geminiGenerate } from "@/lib/gemini";
import { getCompany } from "@/features/company";
import { withShopContact } from "@/features/wa/shop-contact";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { phoneNumberInfo, sendAudioId, sendText, uploadMedia } from "@/lib/whatsapp-cloud";

type Result<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };
const BASE = "/admin/ai-management";

async function gate(action: Action) {
  try {
    return await assertCan("whatsapp", action);
  } catch {
    throw new Error("You don't have permission for AI Management.");
  }
}
const fail = (e: unknown): { ok: false; error: string } => ({ ok: false, error: e instanceof Error ? e.message : "Something went wrong." });
const uuid = z.uuid();

// ------------------------------------------------------------------ settings

export async function saveAiSettingsAction(raw: unknown): Promise<Result> {
  try {
    const me = await gate("edit");
    const parsed = aiSettingsSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
    const admin = createAdminClient();
    const { error } = await admin.from("store_settings").upsert({ key: AI_SETTINGS_KEY, value: parsed.data, is_public: false, updated_by: me.id }, { onConflict: "key" });
    if (error) return { ok: false, error: "Couldn't save the settings." };
    await log(admin, "info", "settings", `AI settings saved by ${me.email ?? me.id}`);
    revalidatePath(BASE, "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function checkConnectionAction(): Promise<Result<Awaited<ReturnType<typeof phoneNumberInfo>>>> {
  try {
    await gate("edit");
    return { ok: true, data: await phoneNumberInfo() };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ inbox / manual chat

export async function setAiModeAction(contactId: string, mode: "ai" | "manual" | "paused"): Promise<Result> {
  try {
    await gate("edit");
    if (!uuid.safeParse(contactId).success || !["ai", "manual", "paused"].includes(mode)) return { ok: false, error: "Bad request" };
    const supabase = await createClient();
    const { error } = await supabase.from("wa_contacts").update({ ai_mode: mode }).eq("id", contactId);
    if (error) return { ok: false, error: "Couldn't change the mode." };
    revalidatePath(`${BASE}/inbox/${contactId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function toggleStarAction(contactId: string, starred: boolean): Promise<Result> {
  try {
    await gate("edit");
    if (!uuid.safeParse(contactId).success) return { ok: false, error: "Bad request" };
    const supabase = await createClient();
    const { error } = await supabase.from("wa_contacts").update({ starred: Boolean(starred) }).eq("id", contactId);
    if (error) return { ok: false, error: "Couldn't save the star." };
    revalidatePath(`${BASE}/inbox`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function sendManualReplyAction(contactId: string, text: string): Promise<Result> {
  try {
    const me = await gate("edit");
    const body = String(text ?? "").trim().slice(0, 4000);
    if (!uuid.safeParse(contactId).success || !body) return { ok: false, error: "Type a message." };
    const supabase = await createClient();
    const { data } = await supabase.from("wa_contacts").select("*").eq("id", contactId).maybeSingle();
    const c = data as Contact | null;
    if (!c) return { ok: false, error: "Chat not found." };
    if (!inServiceWindow(c)) return { ok: false, error: "The customer's last message is older than 24 hours. WhatsApp only allows approved templates now (use Automation Center → campaign, or ask them to message you)." };
    const admin = createAdminClient();
    const withContact = withShopContact(body, await getCompany());
    const r = await sendText(c.wa_id, withContact);
    await saveOutgoing(admin, c.id, { sender: "staff", body: withContact, waMessageId: r.ok ? r.id : null, status: r.ok ? "sent" : "failed", error: r.ok ? null : r.error, createdBy: me.id });
    // A staff reply switches the chat to manual so the AI doesn't talk over the team.
    if (c.ai_mode === "ai") await admin.from("wa_contacts").update({ ai_mode: "manual" }).eq("id", c.id);
    revalidatePath(`${BASE}/inbox/${contactId}`);
    return r.ok ? { ok: true } : { ok: false, error: `WhatsApp refused it: ${r.error}` };
  } catch (e) {
    return fail(e);
  }
}

export async function sendProductsAction(contactId: string, productIds: string[]): Promise<Result> {
  try {
    const me = await gate("edit");
    if (!uuid.safeParse(contactId).success) return { ok: false, error: "Bad request" };
    const supabase = await createClient();
    const { data } = await supabase.from("wa_contacts").select("*").eq("id", contactId).maybeSingle();
    const c = data as Contact | null;
    if (!c) return { ok: false, error: "Chat not found." };
    if (!inServiceWindow(c)) return { ok: false, error: "Outside the 24-hour window: product cards can't be sent now." };
    const products = (await getAllProducts()).filter((p) => productIds.includes(p.id)).slice(0, 5);
    const sent = await sendProductCards(createAdminClient(), c, products.map((product) => ({ product })), "staff", me.id);
    revalidatePath(`${BASE}/inbox/${contactId}`);
    return sent ? { ok: true } : { ok: false, error: "Nothing was sent (check System Logs)." };
  } catch (e) {
    return fail(e);
  }
}

export async function addNoteAction(contactId: string, text: string): Promise<Result> {
  try {
    const me = await gate("edit");
    const body = String(text ?? "").trim().slice(0, 2000);
    if (!uuid.safeParse(contactId).success || !body) return { ok: false, error: "Type a note." };
    const supabase = await createClient();
    const { error } = await supabase.from("wa_messages").insert({ contact_id: contactId, direction: "note", sender: "staff", kind: "text", body, status: "skipped", created_by: me.id });
    if (error) return { ok: false, error: "Couldn't save the note." };
    revalidatePath(`${BASE}/inbox/${contactId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

const leadPatch = z.object({
  name: z.string().trim().max(120).nullable().optional(),
  location: z.string().trim().max(160).nullable().optional(),
  stage: z.enum(STAGES).optional(),
  score: z.number().int().min(0).max(100).optional(),
  score_locked: z.boolean().optional(),
  assigned_to: z.uuid().nullable().optional(),
  follow_up_at: z.iso.datetime({ offset: true }).nullable().optional(),
  follow_up_note: z.string().trim().max(500).nullable().optional(),
});

export async function updateLeadAction(contactId: string, raw: unknown): Promise<Result> {
  try {
    await gate("edit");
    const parsed = leadPatch.safeParse(raw);
    if (!uuid.safeParse(contactId).success || !parsed.success) return { ok: false, error: parsed.error?.issues[0]?.message ?? "Bad request" };
    const patch: Record<string, unknown> = { ...parsed.data };
    // A stage or score set by hand is kept: the AI stops changing it until unlocked.
    if (parsed.data.stage !== undefined || parsed.data.score !== undefined) patch.score_locked = parsed.data.score_locked ?? true;
    if (parsed.data.stage === "follow_up" && !parsed.data.follow_up_at) patch.follow_up_at = new Date(Date.now() + 24 * 3600_000).toISOString();
    const supabase = await createClient();
    const { error } = await supabase.from("wa_contacts").update(patch).eq("id", contactId);
    if (error) return { ok: false, error: "Couldn't save." };
    revalidatePath(BASE, "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function markSaleAction(contactId: string, raw: unknown): Promise<Result> {
  try {
    await gate("edit");
    const p = z.object({ amount: z.number().min(0).max(10_000_000), note: z.string().trim().max(1000).default(""), order_number: z.string().trim().max(20).default("") }).safeParse(raw);
    if (!uuid.safeParse(contactId).success || !p.success) return { ok: false, error: "Enter the sale amount." };
    const supabase = await createClient();
    let orderId: string | null = null;
    if (p.data.order_number) {
      const { data: o } = await supabase.from("orders").select("id").eq("order_number", p.data.order_number.toUpperCase()).maybeSingle();
      orderId = (o as { id: string } | null)?.id ?? null;
      if (!orderId) return { ok: false, error: "Order number not found." };
    }
    const { error } = await supabase
      .from("wa_contacts")
      .update({ stage: "converted", score: 100, score_locked: true, converted_at: new Date().toISOString(), sale_amount: Math.round(p.data.amount * 100), sale_note: p.data.note || null, order_id: orderId, follow_up_at: null })
      .eq("id", contactId);
    if (error) return { ok: false, error: "Couldn't save the sale." };
    // Stop every pending reminder for this customer (retention messages are queued later).
    await createAdminClient().from("wa_jobs").update({ status: "cancelled" }).eq("contact_id", contactId).eq("status", "pending").in("kind", ["automation", "follow_up", "campaign"]);
    revalidatePath(BASE, "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function markLostAction(contactId: string, reason: string): Promise<Result> {
  try {
    await gate("edit");
    if (!uuid.safeParse(contactId).success) return { ok: false, error: "Bad request" };
    const supabase = await createClient();
    const { error } = await supabase.from("wa_contacts").update({ stage: "lost", score_locked: true, lost_reason: String(reason ?? "").slice(0, 300) || null, follow_up_at: null }).eq("id", contactId);
    if (error) return { ok: false, error: "Couldn't save." };
    await createAdminClient().from("wa_jobs").update({ status: "cancelled" }).eq("contact_id", contactId).eq("status", "pending").in("kind", ["automation", "follow_up"]);
    revalidatePath(BASE, "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ AI Training Center

const knowledgeInput = z.object({
  kind: z.enum(KNOWLEDGE_KINDS),
  module: z.string().trim().regex(MODULE_KEY, "Pick a module").default("general"),
  title: z.string().trim().min(2).max(200),
  question: z.string().trim().max(1000).nullable().optional(),
  content: z.string().trim().min(1).max(20000),
  is_active: z.boolean().default(true),
  always_include: z.boolean().default(false),
  images: z.array(z.url().max(500)).max(6).default([]),
});

export async function saveKnowledgeAction(id: string | null, raw: unknown): Promise<Result> {
  try {
    const me = await gate(id ? "edit" : "create");
    const parsed = knowledgeInput.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
    const supabase = await createClient();
    const row = { ...parsed.data, question: parsed.data.question || null, always_include: parsed.data.kind === "instruction" ? true : parsed.data.always_include };
    const { error } = id
      ? await supabase.from("ai_knowledge").update({ ...row, updated_by: me.id }).eq("id", id)
      : await supabase.from("ai_knowledge").insert({ ...row, created_by: me.id, updated_by: me.id });
    if (error) return { ok: false, error: "Couldn't save the knowledge." };
    revalidatePath(`${BASE}/training`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteKnowledgeAction(id: string): Promise<Result> {
  try {
    await gate("delete");
    const supabase = await createClient();
    const { error } = await supabase.from("ai_knowledge").delete().eq("id", id);
    if (error) return { ok: false, error: "Couldn't delete." };
    revalidatePath(`${BASE}/training`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function restoreKnowledgeAction(versionId: string): Promise<Result> {
  try {
    const me = await gate("edit");
    const supabase = await createClient();
    const { data } = await supabase.from("ai_knowledge_versions").select("knowledge_id, kind, title, question, content, is_active").eq("id", versionId).maybeSingle();
    const v = data as { knowledge_id: string; kind: string; title: string; question: string | null; content: string; is_active: boolean } | null;
    if (!v) return { ok: false, error: "Version not found." };
    const { error } = await supabase.from("ai_knowledge").update({ kind: v.kind, title: v.title, question: v.question, content: v.content, is_active: v.is_active, updated_by: me.id }).eq("id", v.knowledge_id);
    if (error) return { ok: false, error: "Couldn't restore." };
    revalidatePath(`${BASE}/training`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Test AI: the full pipeline (catalogue + knowledge + prompt), nothing is sent to anyone. */
export async function testAiAction(question: string): Promise<Result<Awaited<ReturnType<typeof dryRun>>>> {
  try {
    await gate("view");
    const q = String(question ?? "").trim().slice(0, 1000);
    if (!q) return { ok: false, error: "Type a test question." };
    return { ok: true, data: await dryRun(createAdminClient(), q) };
  } catch (e) {
    return fail(e);
  }
}

/** Correct an AI answer: saved as approved knowledge so the AI uses it next time. */
export async function correctAnswerAction(question: string, answer: string, messageId?: string | null): Promise<Result> {
  try {
    const me = await gate("create");
    const q = String(question ?? "").trim().slice(0, 1000);
    const a = String(answer ?? "").trim().slice(0, 5000);
    if (q.length < 2 || !a) return { ok: false, error: "Enter the question and the correct answer." };
    const supabase = await createClient();
    const { error } = await supabase.from("ai_knowledge").insert({ kind: "correction", module: hintFromText(q) ?? "general", title: q.slice(0, 200), question: q, content: a, source: messageId ? `message ${messageId}` : "Training Center", created_by: me.id, updated_by: me.id });
    if (error) return { ok: false, error: "Couldn't save the correction." };
    revalidatePath(`${BASE}/training`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Import knowledge from a file. Excel/CSV: one entry per row (Question / Answer or Title /
 * Content columns). PDF / text: the text is split into short sections (PDF text is read by
 * Gemini, free tier). Entries are saved INACTIVE so the admin reviews them before the AI uses them.
 */
export async function importKnowledgeAction(form: FormData): Promise<Result<{ added: number }>> {
  try {
    const me = await gate("create");
    const file = form.get("file");
    const kind = z.enum(KNOWLEDGE_KINDS).catch("faq").parse(form.get("kind"));
    const knowledgeModule = z.string().regex(MODULE_KEY).catch("general").parse(form.get("module"));
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a file." };
    if (file.size > 8_000_000) return { ok: false, error: "File is larger than 8 MB." };
    const name = file.name.toLowerCase();
    const rows: { title: string; question: string | null; content: string }[] = [];
    if (name.endsWith(".xlsx") || name.endsWith(".csv")) {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const buf = Buffer.from(await file.arrayBuffer());
      if (name.endsWith(".csv")) {
        const { Readable } = await import("node:stream");
        await wb.csv.read(Readable.from(buf));
      } else await wb.xlsx.load(buf as unknown as ArrayBuffer);
      const ws = wb.worksheets[0];
      const header = (ws.getRow(1).values as unknown[]).map((v) => String(v ?? "").toLowerCase().trim());
      const col = (...n: string[]) => header.findIndex((h) => n.some((x) => h.includes(x)));
      const qi = col("question", "title", "name", "topic");
      const ai = col("answer", "content", "details", "description", "info");
      if (qi < 0 || ai < 0) return { ok: false, error: "First row needs columns like Question and Answer (or Title and Content)." };
      ws.eachRow((r, i) => {
        if (i === 1 || rows.length >= 500) return;
        const v = r.values as unknown[];
        const q = String(v[qi] ?? "").trim();
        const a = String(v[ai] ?? "").trim();
        if (q && a) rows.push({ title: q.slice(0, 200), question: q.slice(0, 1000), content: a.slice(0, 20000) });
      });
    } else {
      let text = "";
      if (name.endsWith(".pdf")) {
        const res = await geminiGenerate({
          system: 'Extract the factual business information from this PDF as JSON: {"sections":[{"title":"short title","content":"facts"}]}. Keep prices, terms and numbers exact. Max 40 sections.',
          messages: [{ role: "user", text: "Extract the sections.", images: [{ mimeType: "application/pdf", data: Buffer.from(await file.arrayBuffer()).toString("base64") }] }],
          json: true,
          maxTokens: 8000,
        });
        if (!res.ok) return { ok: false, error: "Couldn't read the PDF (AI unavailable). Try a .txt or Excel file." };
        await createAdminClient().rpc("ai_usage_add", { p_feature: "training_import", p_model: res.usage?.model ?? "gemini", p_in: res.usage?.tokensIn ?? 0, p_out: res.usage?.tokensOut ?? 0, p_cost_micro: 0 });
        const j = extractJson(res.text) as { sections?: { title?: string; content?: string }[] } | null;
        for (const s of j?.sections ?? []) if (s.title && s.content) rows.push({ title: s.title.slice(0, 200), question: null, content: s.content.slice(0, 20000) });
      } else if (name.endsWith(".txt") || name.endsWith(".md")) {
        text = await file.text();
        const parts = text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p.length > 20);
        for (const p of parts.slice(0, 200)) rows.push({ title: p.split("\n")[0].slice(0, 120), question: null, content: p.slice(0, 20000) });
      } else return { ok: false, error: "Use PDF, Excel (.xlsx), CSV or text files." };
    }
    if (!rows.length) return { ok: false, error: "Nothing usable was found in the file." };
    const supabase = await createClient();
    const { error } = await supabase.from("ai_knowledge").insert(rows.map((r) => ({ ...r, kind, module: knowledgeModule, is_active: form.get("active") === "1", source: file.name.slice(0, 200), created_by: me.id, updated_by: me.id })));
    if (error) return { ok: false, error: "Couldn't save the imported entries." };
    revalidatePath(`${BASE}/training`);
    return { ok: true, data: { added: rows.length } };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ templates & automations

export async function saveProductTemplateAction(id: string | null, raw: unknown): Promise<Result> {
  try {
    const me = await gate("edit");
    const p = z.object({ name: z.string().trim().min(2).max(80), category_id: z.uuid().nullable(), is_default: z.boolean(), is_active: z.boolean(), config: productCardConfig }).safeParse(raw);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Please check the template." };
    const supabase = await createClient();
    if (p.data.is_default) {
      let q = supabase.from("wa_templates").update({ is_default: false }).eq("kind", "product");
      q = p.data.category_id ? q.eq("category_id", p.data.category_id) : q.is("category_id", null);
      await (id ? q.neq("id", id) : q);
    }
    const row = { kind: "product", ...p.data, updated_by: me.id };
    const { error } = id ? await supabase.from("wa_templates").update(row).eq("id", id) : await supabase.from("wa_templates").insert(row);
    if (error) return { ok: false, error: "Couldn't save the template." };
    revalidatePath(`${BASE}/templates`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteTemplateAction(id: string): Promise<Result> {
  try {
    await gate("delete");
    const supabase = await createClient();
    const { error } = await supabase.from("wa_templates").delete().eq("id", id).eq("is_default", false);
    if (error) return { ok: false, error: "Couldn't delete (default templates can't be deleted)." };
    revalidatePath(`${BASE}/templates`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function saveAutomationAction(id: string, raw: unknown): Promise<Result> {
  try {
    const me = await gate("edit");
    const p = z
      .object({
        is_active: z.boolean(),
        body: z.string().trim().min(5).max(1024),
        meta_template_name: z.string().trim().regex(/^$|^[a-z0-9_]{1,512}$/, "Meta template names use lowercase letters, numbers and _").transform((s) => s || null),
        meta_language: z.string().trim().max(10).default("en"),
        delay_hours: z.number().min(0).max(2000),
      })
      .safeParse(raw);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Please check the automation." };
    const supabase = await createClient();
    const { data: cur } = await supabase.from("wa_templates").select("config").eq("id", id).maybeSingle();
    const { delay_hours, ...rest } = p.data;
    const { error } = await supabase.from("wa_templates").update({ ...rest, config: { ...((cur as { config?: object } | null)?.config ?? {}), delay_hours }, updated_by: me.id }).eq("id", id).eq("kind", "automation");
    if (error) return { ok: false, error: "Couldn't save." };
    revalidatePath(`${BASE}/automations`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function createCampaignTemplateAction(automation: string): Promise<Result> {
  try {
    const me = await gate("create");
    const a = AUTOMATIONS.find((x) => x.key === automation);
    if (!a) return { ok: false, error: "Unknown automation." };
    const supabase = await createClient();
    const { error } = await supabase.from("wa_templates").insert({
      kind: "automation", name: a.label, automation: a.key, is_default: true, is_active: false, config: { delay_hours: 0, max_sends: 1 },
      body: a.key === "new_product" ? "Hi {name}! New at KING DAY: {product} at {price}. Reply here to know more." : "Hi {name}! Special offer at KING DAY: {offer}. Reply here to know more.",
      updated_by: me.id,
    });
    if (error) return { ok: false, error: "Already exists." };
    revalidatePath(`${BASE}/automations`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** Runs the automation scan + due jobs now (same as the cron). */
export async function runAutomationsNowAction(): Promise<Result<{ queued: Record<string, number>; done: number; failed: number }>> {
  try {
    await gate("edit");
    const admin = createAdminClient();
    const queued = await scanAutomations(admin);
    const r = await runJobs(admin, 30, 40_000);
    revalidatePath(`${BASE}/automations`);
    return { ok: true, data: { queued, ...r } };
  } catch (e) {
    return fail(e);
  }
}

/**
 * Campaign (new product / special offer) to opted-in customers of chosen stages. Outside the
 * 24-hour window WhatsApp requires an APPROVED marketing template, so the template must have
 * its Meta template name set.
 */
export async function sendCampaignAction(raw: unknown): Promise<Result<{ queued: number }>> {
  try {
    await gate("approve");
    const p = z
      .object({
        template_id: z.uuid().nullable().default(null),
        stages: z.array(z.enum(STAGES)).min(1, "Pick at least one lead group"),
        product_id: z.uuid().nullable(),
        /** Only customers who asked about this product. */
        interest_product: z.uuid().nullable().default(null),
        /** Leave out customers who already have a bill / paid order. */
        skip_billed: z.boolean().default(false),
        offer: z.string().trim().max(300).default(""),
        /** Free-text broadcast: only to customers who wrote in the last 24 h (WhatsApp rule). */
        text: z.string().trim().max(1000).default(""),
        limit: z.number().int().min(1).max(1000).default(200),
      })
      .safeParse(raw);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Please check the campaign." };
    const admin = createAdminClient();
    const textMode = Boolean(p.data.text);
    type CampaignTpl = { id: string; automation: string; meta_template_name: string | null; is_active: boolean };
    let tpl = null as CampaignTpl | null;
    if (!textMode) {
      const { data: t } = await admin.from("wa_templates").select("id, automation, meta_template_name, is_active").eq("id", p.data.template_id ?? "").maybeSingle();
      tpl = t as CampaignTpl | null;
      if (!tpl || !["new_product", "special_offer"].includes(tpl.automation)) return { ok: false, error: "Choose a campaign template." };
      if (!tpl.meta_template_name) return { ok: false, error: "Set the approved Meta template name on this campaign first (WhatsApp rule for marketing messages)." };
    }
    let q = admin.from("wa_contacts").select("id, wa_id").eq("opted_in", true).in("stage", p.data.stages);
    if (textMode) q = q.gt("last_inbound_at", new Date(Date.now() - 23.5 * 3600_000).toISOString());
    if (p.data.interest_product) q = q.not(`interests->${p.data.interest_product}`, "is", null);
    const { data: rows } = await q.order("last_contact_at", { ascending: false }).limit(p.data.skip_billed ? 5000 : p.data.limit);
    let list = (rows ?? []) as { id: string; wa_id: string }[];
    if (p.data.skip_billed) {
      const { billedByPhone, phoneKey } = await import("@/features/wa/billed");
      const billed = await billedByPhone(admin);
      list = list.filter((c) => !billed.has(phoneKey(c.wa_id)));
    }
    list = list.slice(0, p.data.limit);
    const stamp = Date.now().toString(36);
    let queued = 0;
    for (const [i, c] of list.entries()) {
      // Spread sends (about 1 per 2 s) to stay well inside WhatsApp rate limits.
      const payload = textMode ? { text: p.data.text } : { template_id: tpl!.id, product_id: p.data.product_id, offer: p.data.offer, force_template: true };
      const ok = await queueJob(admin, { kind: "campaign", contactId: c.id, dedupeKey: `campaign:${tpl?.id ?? "text"}:${stamp}:${c.id}`, runAt: new Date(Date.now() + i * 2000), payload });
      if (ok) queued++;
    }
    await log(admin, "info", "campaign", `${textMode ? "Text broadcast" : `Campaign ${tpl!.automation}`} queued for ${queued} customers`);
    return { ok: true, data: { queued } };
  } catch (e) {
    return fail(e);
  }
}

export async function retryJobAction(id: string): Promise<Result> {
  try {
    await gate("edit");
    const admin = createAdminClient();
    await admin.from("wa_jobs").update({ status: "pending", run_at: new Date().toISOString(), attempts: 0 }).eq("id", id).in("status", ["failed", "done"]);
    await runJobs(admin, 5, 30_000);
    revalidatePath(BASE, "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function sendTestReportAction(): Promise<Result<string>> {
  try {
    await gate("edit");
    const admin = createAdminClient();
    const s = await loadSettings(admin);
    if (!s.main_number.number) return { ok: false, error: "Enter the main number first." };
    const { deliverToMainNumber } = await import("@/features/wa/notify");
    const { buildLeadReport } = await import("@/features/wa/report");
    const report = { name: "TEST Customer", waId: "910000000000", location: "Kozhikode", stage: "hot" as const, score: 64, product: "Test product", price: 1500000, summary: "This is a test lead report from KING DAY AI Management.", questions: ["delivery?"], intent: "test", lastMessage: "test", action: "No action — test", link: "https://www.kingday.in/admin/ai-management" };
    const r = await deliverToMainNumber(admin, { ...s, main_number: { ...s.main_number, enabled: true } }, report, buildLeadReport(report));
    return r.ok ? { ok: true, data: `Sent by ${r.via}` } : { ok: false, error: r.error };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ WhatsApp orders

export async function setWaOrderStatusAction(id: string, status: "paid" | "cancelled" | "payment", note?: string): Promise<Result> {
  try {
    await gate("edit");
    if (!uuid.safeParse(id).success) return { ok: false, error: "Order not found." };
    const admin = createAdminClient();
    const { data: order } = await admin.from("wa_orders").select("id, order_number, contact_id, status").eq("id", id).maybeSingle();
    if (!order) return { ok: false, error: "Order not found." };
    const { error } = await admin.from("wa_orders").update({ status, ...(note !== undefined ? { staff_note: note.slice(0, 500) } : {}) }).eq("id", id);
    if (error) return { ok: false, error: "Couldn't update the order." };
    if (status === "paid" && order.status !== "paid") {
      const { data: c } = await admin.from("wa_contacts").select("*").eq("id", order.contact_id).maybeSingle();
      const contact = c as Contact | null;
      if (contact) {
        const { orderText } = await import("@/features/wa/orders");
        const lang = contact.language === "en" ? "en" : "ml";
        const text = orderText(lang).paid(order.order_number);
        const r = inServiceWindow(contact) ? await sendText(contact.wa_id, text) : null;
        await saveOutgoing(admin, contact.id, { sender: "staff", body: text, waMessageId: r?.ok ? r.id : null, status: r?.ok ? "sent" : r ? "failed" : "skipped", error: r && !r.ok ? r.error : null });
        await admin.from("wa_contacts").update({ stage: "converted", intent: "purchase" }).eq("id", contact.id);
      }
    }
    revalidatePath(`${BASE}/orders`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ Training modules (custom) + photos

const moduleInput = z.object({
  name: z.string().trim().min(2, "Module name is too short").max(60),
  description: z.string().trim().max(500).default(""),
  keywords: z.string().trim().max(1000).default(""),
  is_active: z.boolean().default(true),
});

export async function saveModuleAction(key: string | null, raw: unknown): Promise<Result<{ key: string }>> {
  try {
    await gate(key ? "edit" : "create");
    const parsed = moduleInput.safeParse(raw);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form." };
    const admin = createAdminClient();
    let k = key;
    if (k) {
      if (!MODULE_KEY.test(k)) return { ok: false, error: "Module not found." };
      const { error } = await admin.from("ai_modules").update(parsed.data).eq("key", k);
      if (error) return { ok: false, error: "Couldn't save the module." };
    } else {
      const slug = parsed.data.name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30);
      k = `${slug.length >= 2 ? slug : "module"}_${Math.random().toString(36).slice(2, 6)}`;
      const { error } = await admin.from("ai_modules").insert({ key: k, ...parsed.data });
      if (error) return { ok: false, error: "Couldn't create the module." };
    }
    revalidatePath(`${BASE}/training`);
    return { ok: true, data: { key: k } };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteModuleAction(key: string): Promise<Result> {
  try {
    await gate("delete");
    if (!MODULE_KEY.test(key) || key === "general") return { ok: false, error: "This module can't be deleted." };
    const admin = createAdminClient();
    // Its knowledge moves to General (nothing is lost).
    await admin.from("ai_knowledge").update({ module: "general" }).eq("module", key);
    const { error } = await admin.from("ai_modules").delete().eq("key", key);
    if (error) return { ok: false, error: "Couldn't delete the module." };
    revalidatePath(`${BASE}/training`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

/** One training photo (JPEG/PNG, max 5 MB) → public URL the AI can send on WhatsApp. */
export async function uploadTrainingPhotoAction(form: FormData): Promise<Result<{ url: string }>> {
  try {
    await gate("create");
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return { ok: false, error: "Choose a photo." };
    if (!["image/jpeg", "image/png"].includes(file.type)) return { ok: false, error: "Use a JPG or PNG photo (WhatsApp doesn't accept other types)." };
    if (file.size > 5 * 1024 * 1024) return { ok: false, error: "Photo is larger than 5 MB." };
    const admin = createAdminClient();
    const path = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${file.type === "image/png" ? "png" : "jpg"}`;
    const { error } = await admin.storage.from("ai-training").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type });
    if (error) return { ok: false, error: "Upload failed." };
    return { ok: true, data: { url: admin.storage.from("ai-training").getPublicUrl(path).data.publicUrl } };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ staff voice notes

/** Staff voice note from the Inbox (MP3/OGG/M4A, max 5 MB, ~2 min) → sent to the customer. Not stored by us. */
export async function sendVoiceNoteAction(contactId: string, form: FormData): Promise<Result> {
  try {
    const me = await gate("edit");
    if (!uuid.safeParse(contactId).success) return { ok: false, error: "Customer not found." };
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return { ok: false, error: "Nothing was recorded." };
    const mime = file.type.split(";")[0];
    if (!["audio/mpeg", "audio/ogg", "audio/mp4", "audio/aac"].includes(mime)) return { ok: false, error: "This voice format isn't supported." };
    if (file.size > 5 * 1024 * 1024) return { ok: false, error: "Voice note is too long (max ~2 minutes)." };
    const admin = createAdminClient();
    const { data } = await admin.from("wa_contacts").select("*").eq("id", contactId).maybeSingle();
    const c = data as Contact | null;
    if (!c) return { ok: false, error: "Customer not found." };
    if (!inServiceWindow(c)) return { ok: false, error: "The customer hasn't messaged in 24 hours, so WhatsApp only allows a template now." };
    const up = await uploadMedia(new Uint8Array(await file.arrayBuffer()), mime, `voice.${mime === "audio/mpeg" ? "mp3" : mime === "audio/ogg" ? "ogg" : "m4a"}`);
    if (!up.ok) {
      await log(admin, "error", "voice", `Voice upload failed (${mime}, ${Math.round(file.size / 1024)} KB): ${up.error}`, { contact: c.id });
      return { ok: false, error: `Upload failed: ${up.error}` };
    }
    const r = await sendAudioId(c.wa_id, up.id);
    await saveOutgoing(admin, c.id, { sender: "staff", kind: "audio", body: "🎤 Voice note", waMessageId: r.ok ? r.id : null, status: r.ok ? "sent" : "failed", error: r.ok ? null : r.error, meta: { media_id: up.id }, createdBy: me.id });
    if (!r.ok) {
      await log(admin, "error", "voice", `Voice send failed: ${r.error}`, { contact: c.id });
      return { ok: false, error: r.error };
    }
    revalidatePath(`${BASE}/inbox/${contactId}`);
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ live chat

/**
 * A tiny fingerprint of an open chat (last 20 message ids + statuses, contact updated_at).
 * The chat screen polls this instead of reloading the whole page, and refreshes only when
 * it changes: a few hundred bytes per check instead of the full chat and product list.
 */
export async function chatSignatureAction(contactId: string): Promise<string | null> {
  try {
    await gate("view");
    if (!uuid.safeParse(contactId).success) return null;
    const supabase = await createClient();
    const [{ data: c }, { data: msgs }] = await Promise.all([
      supabase.from("wa_contacts").select("updated_at").eq("id", contactId).maybeSingle(),
      supabase.from("wa_messages").select("id, status").eq("contact_id", contactId).order("created_at", { ascending: false }).limit(20),
    ]);
    return `${(c as { updated_at?: string } | null)?.updated_at ?? ""}|${(msgs ?? []).map((m) => `${m.id}:${m.status}`).join(",")}`;
  } catch {
    return null;
  }
}
