import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageHero } from "@/components/store/page-hero";
import { CategoryIcon, ProductVisual } from "@/components/store/product-visual";
import { SeoLocalBlock } from "@/components/store/seo-local-block";
import { Container } from "@/components/store/section";
import { getAllCategories, getCategories } from "@/features/catalog/queries";
import { Thumb } from "@/components/store/thumb";

export const metadata: Metadata = {
  title: "Shop by Category",
  description: "Browse KING DAY categories: electric jeeps & cars, bikes, scooters, tricycles, cycles, toys and baby accessories.",
  alternates: { canonical: "/categories" },
};

export default async function CategoriesPage() {
  const [categories, all] = await Promise.all([getCategories(), getAllCategories()]);
  return (
    <>
      <PageHero
        title="Categories"
        description="From a toddler's first trike to a 4x4 electric jeep, find the right ride for every age."
        crumbs={[{ name: "Home", href: "/" }, { name: "Categories" }]}
      />
      <Container className="py-5 sm:py-14">
        {/* Phones: every main category at once in a compact grid (admin photos), no sideways scroll. */}
        <ul className="grid grid-cols-3 gap-2 sm:hidden">
          {categories.map((c, i) => {
            const subs = all.filter((s) => s.parentSlug === c.slug).length;
            return (
              <li key={c.slug}>
                <Link href={`/categories/${c.slug}`} className={`flex h-full flex-col items-center gap-1.5 rounded-2xl border border-white px-1.5 py-2.5 text-center shadow-card active:scale-[0.98] ${["bg-royal-50", "bg-[#fbeef8]", "bg-[#f1ecfb]", "bg-gold-50"][i % 4]}`}>
                  <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-white/80">
                    {c.imageUrl ? (
                      <Thumb src={c.imageUrl} px={80} eager={i < 9} className="size-full object-contain p-1" />
                    ) : (
                      <CategoryIcon slug={c.slug} strokeWidth={1.4} className="size-8 text-royal" />
                    )}
                  </span>
                  <span className="line-clamp-2 min-h-[2.2em] font-heading text-[0.7rem] leading-tight font-bold break-words text-deep">{c.name}</span>
                  <span className="text-[0.62rem] text-muted-foreground">{c.productCount} items{subs ? ` · ${subs} types` : ""}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <ul className="hidden gap-5 sm:grid sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((c) => (
            <li key={c.slug}>
              <Link href={`/categories/${c.slug}`} className="group block overflow-hidden rounded-2xl border bg-white transition-shadow duration-500 hover:shadow-lift focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
                <ProductVisual categorySlug={c.slug} className="aspect-[16/10]" iconClassName="size-[24%] transition-transform duration-500 ease-royal group-hover:scale-110" />
                <div className="flex items-start justify-between gap-4 p-5">
                  <div>
                    <h2 className="font-heading text-lg font-bold text-deep">{c.name}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{c.description}</p>
                    <p className="mt-3 text-xs font-semibold text-royal">{c.productCount} products</p>
                  </div>
                  <ArrowRight aria-hidden className="mt-1 size-5 shrink-0 text-royal-300 transition-transform group-hover:translate-x-1 group-hover:text-royal" />
                </div>
              </Link>
              {all.some((s) => s.parentSlug === c.slug) ? (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {all
                    .filter((s) => s.parentSlug === c.slug)
                    .map((s) => (
                      <li key={s.slug}>
                        <Link href={`/categories/${s.slug}`} className="inline-flex h-9 items-center gap-1.5 rounded-full border bg-white px-3.5 text-sm font-medium text-deep hover:border-royal-200 hover:text-royal">
                          {s.name} <span className="text-xs text-muted-foreground">{s.productCount}</span>
                        </Link>
                      </li>
                    ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
        <SeoLocalBlock keyword="Kids Electric Cars, Cycles & Toys" />
      </Container>
    </>
  );
}
