import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { KnowledgeEditor, KnowledgeImport, ReviewReplies, TestAi, type Knowledge, type Version } from "@/components/admin/wa/training";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { AiModule } from "@/features/wa/settings";
import { getAllProducts } from "@/features/catalog/queries";
import { mainCategoryOf } from "@/features/wa/product-match";

export const metadata: Metadata = { title: "AI Training Center" };

async function Content() {
  const supabase = await createClient();
  const [{ data: items }, { data: versions }, { data: replies }, { data: mods }] = await Promise.all([
    supabase.from("ai_knowledge").select("id, kind, module, title, question, content, is_active, always_include, images, version, source, updated_at").order("updated_at", { ascending: false }).limit(500),
    supabase.from("ai_knowledge_versions").select("id, knowledge_id, version, title, content, changed_at").order("version", { ascending: false }).limit(500),
    supabase.from("wa_messages").select("id, contact_id, body, created_at").eq("sender", "ai").eq("kind", "text").order("created_at", { ascending: false }).limit(15),
    createAdminClient().from("ai_modules").select("key, name, description, keywords, sort, is_active").order("sort").order("name"),
  ]);
  const modules = (mods ?? []) as AiModule[];
  const productCounts: Record<string, number> = {};
  for (const p of await getAllProducts()) {
    const m = p.price > 0 ? mainCategoryOf(p) : null;
    if (m) productCounts[m] = (productCounts[m] ?? 0) + 1;
  }
  const ai = (replies ?? []) as { id: string; contact_id: string; body: string | null; created_at: string }[];
  // The customer message each reply answered (one small query).
  const questions = new Map<string, string>();
  if (ai.length) {
    const { data: ins } = await supabase.from("wa_messages").select("contact_id, body, created_at").eq("direction", "in").in("contact_id", [...new Set(ai.map((a) => a.contact_id))]).order("created_at", { ascending: false }).limit(200);
    for (const a of ai) {
      const q = ((ins ?? []) as { contact_id: string; body: string | null; created_at: string }[]).find((m) => m.contact_id === a.contact_id && m.created_at <= a.created_at);
      questions.set(a.id, q?.body ?? "");
    }
  }
  return (
    <>
      <PageHeader title="AI Training Center" description="Teach the AI with verified business knowledge (lightweight search, no paid fine-tuning). Test it, correct it and roll back any change." />
      <div className="flex flex-col gap-4">
        <TestAi />
        <KnowledgeEditor items={(items ?? []) as Knowledge[]} versions={(versions ?? []) as Version[]} modules={modules} productCounts={productCounts} />
        <KnowledgeImport modules={modules} />
        <ReviewReplies rows={ai.map((a) => ({ id: a.id, contactId: a.contact_id, reply: a.body ?? "", at: a.created_at, question: questions.get(a.id) ?? "" }))} />
      </div>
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
