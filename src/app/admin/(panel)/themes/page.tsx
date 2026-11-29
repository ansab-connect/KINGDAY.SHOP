import type { Metadata } from "next";
import { HeroThemesEditor } from "@/components/admin/hero-themes-editor";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { Card, CardContent } from "@/components/ui/card";
import { getHeroThemes } from "@/features/marketing/hero-themes";
import { getAllCategories, getAllProducts } from "@/features/catalog/queries";

export const metadata: Metadata = { title: "Season & Theme Management" };

async function Content() {
  const [value, categories, products] = await Promise.all([getHeroThemes(), getAllCategories(), getAllProducts()]);
  return (
    <>
      <PageHeader
        title="Season & Theme Management"
        description="Switch the website between STANDARD and a seasonal sale campaign. Each campaign has its own hero banner (desktop + mobile), headline, button, featured products, colours and dates."
      />
      <Card className="shadow-card">
        <CardContent>
          <HeroThemesEditor
            initial={value}
            categories={categories.filter((c) => !c.parentSlug).map((c) => ({ slug: c.slug, name: c.name }))}
            products={products.map((p) => ({ id: p.id, name: p.name }))}
          />
        </CardContent>
      </Card>
    </>
  );
}

export default function ThemesPage() {
  return (
    <StaffOnly module="cms">
      <Content />
    </StaffOnly>
  );
}
