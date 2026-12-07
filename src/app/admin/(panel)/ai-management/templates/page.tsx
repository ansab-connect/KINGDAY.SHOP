import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { TemplateBuilder, type ProductTpl } from "@/components/admin/wa/templates";
import { getAllProducts } from "@/features/catalog/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Message Template Builder" };

async function Content() {
  const supabase = await createClient();
  const [{ data: tpl }, { data: cats }, products] = await Promise.all([
    supabase.from("wa_templates").select("id, name, category_id, is_default, is_active, config").eq("kind", "product").order("created_at"),
    supabase.from("categories").select("id, name").order("name"),
    getAllProducts(),
  ]);
  const sample = products.find((p) => p.images.length && p.stock > 0) ?? products[0] ?? null;
  return (
    <>
      <PageHeader title="Message Template Builder" description="How product messages look on WhatsApp: photo, 3–4 features, MRP, offer price and an optional link — per category." />
      <TemplateBuilder
        templates={(tpl ?? []) as ProductTpl[]}
        categories={(cats ?? []) as { id: string; name: string }[]}
        sample={sample ? { name: sample.name, slug: sample.slug, mrp: sample.mrp, price: sample.price, stock: sample.stock, highlights: sample.highlights, specs: sample.specs, ageRange: sample.ageRange, images: sample.images.slice(0, 1) } : null}
      />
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
