import { categoryKeyword, clip, isElectricCycle } from "@/lib/seo";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHero } from "@/components/store/page-hero";
import { SeoLocalBlock } from "@/components/store/seo-local-block";
import { Container } from "@/components/store/section";
import { ListingSkeleton } from "@/components/store/shop/listing-skeleton";
import { ProductListing } from "@/components/store/shop/product-listing";
import { BicycleTypeCards, FinderBanner } from "@/components/store/bicycles/bicycle-nav";
import { getBicycleTree } from "@/features/catalog/bicycle-queries";
import { isBicycleCategory } from "@/features/catalog/bicycles";
import { getAllCategories, getCategoryBySlug, getCategoryTrail } from "@/features/catalog/queries";

export async function generateStaticParams() {
  const all = await getAllCategories();
  // Cache Components requires at least one param; an unknown slug renders the 404 page.
  return all.length ? all.map((c) => ({ slug: c.slug })) : [{ slug: "all" }];
}

export async function generateMetadata({ params }: PageProps<"/categories/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) return { title: "Category not found" };
  // Bicycles cover adults too (Men's, Women's), so no "for Kids" there.
  const adultsToo = isBicycleCategory(await getBicycleTree(), category);
  const kw = categoryKeyword(category.slug, category.name);
  const name = adultsToo ? category.name : kw === category.name ? `${category.name} for Kids` : kw;
  if (isElectricCycle(category.slug)) {
    const size = category.slug === "electric-cycles" ? "" : `${category.name} `;
    const d =
      category.seoDescription ??
      clip(`${size}Electric cycles in Calicut (Kozhikode), Kerala – Hornback, AOKI & more with price list. Visit our electric cycle showroom for a test ride; EMI, warranty & delivery across Kerala and India.`, 165);
    return {
      title: category.seoTitle ?? `${size}Electric Cycles in Calicut, Kerala – Price List & Showroom`,
      description: d,
      alternates: { canonical: `/categories/${category.slug}` },
      openGraph: { title: `${size}Electric Cycles | KING DAY`, description: d },
    };
  }
  const description = category.seoDescription ?? clip(`Buy ${name.toLowerCase()} in Calicut (Kozhikode), Kerala at KING DAY. ${category.description ?? ""} Delivery across Kerala and all over India, EMI available.`.replace(/\s+/g, " "), 160);
  return {
    title: category.seoTitle ?? `${name} in Calicut, Kerala – Buy Online India`,
    description,
    alternates: { canonical: `/categories/${category.slug}` },
    openGraph: { title: `${name} | KING DAY`, description },
  };
}

async function CategoryContent({ params, searchParams }: Pick<PageProps<"/categories/[slug]">, "params" | "searchParams">) {
  const { slug } = await params;
  const category = await getCategoryBySlug(slug);
  if (!category) notFound();
  const [all, trail, bikes] = await Promise.all([getAllCategories(), getCategoryTrail(category.slug), getBicycleTree()]);
  const isBicycles = isBicycleCategory(bikes, category);
  const isBicycleHome = isBicycles && bikes.root?.slug === category.slug;
  const parent = category.parentSlug ? all.find((c) => c.slug === category.parentSlug) ?? null : null;
  // Categories nest to any depth. With sub-categories: show them (go one level deeper).
  // At the last level: show its siblings, so shoppers can switch sideways.
  // Own sub-categories, plus categories set to "Also show in" this one (e.g. Tricycles inside Toys).
  const own = all.filter((c) => c.parentSlug === category.slug || c.alsoShowIn?.includes(category.slug));
  const top = own.length || !parent ? category : parent;
  const children = own.length ? own : parent ? all.filter((c) => c.parentSlug === parent.slug) : [];

  return (
    <>
      <PageHero
        title={category.name}
        description={category.description}
        crumbs={[
          { name: "Home", href: "/" },
          { name: "Categories", href: "/categories" },
          ...trail.filter((c) => c.slug !== category.slug).map((c) => ({ name: c.name, href: `/categories/${c.slug}` })),
          { name: category.name },
        ]}
      />
      <Container className="py-4 sm:py-12">
        {(() => {
          const back = trail.filter((c) => c.slug !== category.slug).at(-1);
          return (
            <Link href={back ? `/categories/${back.slug}` : "/categories"} className="mb-3 inline-flex h-9 items-center gap-1.5 rounded-full border bg-white px-3.5 text-sm font-semibold text-deep hover:border-royal-200 hover:text-royal">
              <ArrowLeft aria-hidden className="size-4" /> {back ? `Back to ${back.name}` : "All categories"}
            </Link>
          );
        })()}
        {isBicycles ? <FinderBanner compact={!isBicycleHome} /> : null}
        {isBicycleHome ? <BicycleTypeCards tree={bikes} /> : null}
        {children.length && !isBicycleHome ? (
          <nav aria-label={`${top.name} sub-categories`} className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:mb-6 sm:px-0">
            <ul className="flex gap-2 sm:flex-wrap">
              {[{ slug: top.slug, name: `All ${top.name}`, productCount: top.productCount }, ...children].map((c) => {
                const on = c.slug === category.slug;
                return (
                  <li key={c.slug}>
                    <Link
                      href={`/categories/${c.slug}`}
                      aria-current={on ? "page" : undefined}
                      className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold sm:h-10 sm:px-4 sm:text-sm transition-colors ${on ? "border-royal bg-royal text-white" : "bg-white text-deep hover:border-royal-200 hover:text-royal"}`}
                    >
                      {c.name} <span className={`text-xs font-normal ${on ? "text-white/75" : "text-muted-foreground"}`}>{c.productCount}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        ) : null}
        <Suspense fallback={<ListingSkeleton />}>
          <ProductListing searchParams={searchParams} basePath={`/categories/${category.slug}`} fixed={{ category: category.slug }} />
        </Suspense>
        <SeoLocalBlock
          keyword={isElectricCycle(category.slug) ? "Electric Cycles" : isBicycles ? category.name : categoryKeyword(category.slug, category.name)}
          links={all.filter((c) => !c.parentSlug && c.slug !== category.slug).slice(0, 8).map((c) => ({ name: c.name, href: `/categories/${c.slug}` }))}
        />
      </Container>
    </>
  );
}

export default function CategoryPage(props: PageProps<"/categories/[slug]">) {
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <CategoryContent params={props.params} searchParams={props.searchParams} />
    </Suspense>
  );
}
