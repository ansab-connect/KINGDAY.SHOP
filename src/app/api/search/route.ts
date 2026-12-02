import { type NextRequest, NextResponse } from "next/server";
import { getAllCategories, getAllProducts, getBrands, searchVocabulary } from "@/features/catalog/queries";
import { productDoc, rank, suggestQuery } from "@/features/catalog/search";
import { formatPaise } from "@/lib/format";

/**
 * Header autocomplete: products (picture, name, price), categories and brands that match
 * the typed text, tolerant of partial words and small typos. Public catalogue data only.
 */
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ products: [], categories: [], brands: [], suggestion: null });
  const [products, categories, brands] = await Promise.all([getAllProducts(), getAllCategories(), getBrands()]);
  const nameBySlug = new Map(categories.map((c) => [c.slug, c.name]));
  const p = rank(products, q, (x) => productDoc(x, [...(x.category.path ?? []), ...(x.alsoIn ?? [])].map((s) => nameBySlug.get(s) ?? "")));
  const live = categories.filter((c) => c.productCount > 0);
  const c = rank(live, q, (x) => ({ fields: [{ text: x.name, weight: 10 }, { text: `${x.description} ${x.seoTitle ?? ""}`, weight: 2 }] }));
  const b = rank(brands, q, (x) => ({ fields: [{ text: x.name, weight: 10 }] }));
  const body = {
    products: p.items.slice(0, 6).map((x) => ({
      href: `/products/${x.slug}`,
      name: x.name,
      image: x.images[0]?.src ?? null,
      price: formatPaise(x.price),
      category: x.category.name,
    })),
    categories: (c.related ? [] : c.items).slice(0, 4).map((x) => ({ href: `/categories/${x.slug}`, name: x.name, image: x.imageUrl, count: x.productCount })),
    brands: (b.related ? [] : b.items).slice(0, 3).map((x) => ({ href: `/shop?brand=${encodeURIComponent(x.slug)}`, name: x.name })),
    related: p.related,
    suggestion: !p.items.length || p.related ? suggestQuery(q, searchVocabulary(products, categories)) : null,
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "public, max-age=60, s-maxage=300" } });
}
