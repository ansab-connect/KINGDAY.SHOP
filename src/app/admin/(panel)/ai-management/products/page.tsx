import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { Stat } from "@/components/admin/wa/shared";
import { getAllProducts } from "@/features/catalog/queries";
import { budgetFrom, candidateLines, findCandidates, MAIN_CATEGORIES, mainCategoryOf } from "@/features/wa/product-match";
import { formatPaise } from "@/lib/format";

export const metadata: Metadata = { title: "Product Intelligence" };

async function Content({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q)?.slice(0, 200) ?? "";
  const products = await getAllProducts();
  const rows = products.map((p) => {
    const issues = [
      !p.images.length && "no photo",
      !p.specs.length && !p.highlights.length && "no features/specs",
      !p.ageRange && "no age",
      !p.specs.some((s) => /batt|volt/i.test(s.label)) && /jeep|car|bike|scooter|electric/i.test(`${p.name} ${p.category.name}`) && "no battery spec",
      !mainCategoryOf(p) && "category not recognised",
    ].filter(Boolean) as string[];
    return { p, main: mainCategoryOf(p), issues };
  });
  const byMain = MAIN_CATEGORIES.map((m) => ({ ...m, n: rows.filter((r) => r.main === m.key).length }));
  const test = q ? findCandidates(products, { text: q, budgetRupees: budgetFrom(q), limit: 6 }) : [];
  return (
    <>
      <PageHeader title="Product Intelligence" description="Exactly what the AI knows about your catalogue (read live from the product database, cached). Fix the gaps below so answers stay accurate." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Products" value={products.length} />
        {byMain.map((m) => <Stat key={m.key} label={m.label} value={m.n} />)}
      </div>
      <section className="mt-6 rounded-2xl border bg-white p-4 shadow-card">
        <h2 className="font-heading font-semibold text-deep">What would the AI find?</h2>
        <form className="mt-3 flex gap-2">
          <input name="q" defaultValue={q} placeholder="e.g. 5 vayassulla molkku scooter under 10000" className="h-10 flex-1 rounded-lg border px-3 text-sm" />
          <button className="h-10 rounded-lg bg-royal px-4 text-sm font-semibold text-white">Search</button>
        </form>
        {q ? <pre className="mt-3 overflow-x-auto rounded-lg bg-muted/50 p-3 text-xs whitespace-pre-wrap">{test.length ? candidateLines(test) : "No products matched — the AI will ask the customer what they need."}</pre> : null}
      </section>
      <div className="mt-6 overflow-x-auto rounded-2xl border bg-white shadow-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground uppercase">
            <tr><th className="px-4 py-2">Product</th><th className="px-3 py-2">AI category</th><th className="px-3 py-2 text-right">MRP</th><th className="px-3 py-2 text-right">Offer</th><th className="px-3 py-2 text-right">Stock</th><th className="px-3 py-2">Gaps</th></tr>
          </thead>
          <tbody className="divide-y">
            {rows.sort((a, b) => b.issues.length - a.issues.length).map(({ p, main, issues }) => (
              <tr key={p.id}>
                <td className="px-4 py-2"><a className="font-medium text-deep hover:underline" href={`/admin/products?q=${encodeURIComponent(p.sku)}`}>{p.name}</a><p className="text-xs text-muted-foreground">{p.category.name}{p.ageRange ? ` · ${p.ageRange}` : ""}</p></td>
                <td className="px-3 py-2 text-xs">{main ? MAIN_CATEGORIES.find((m) => m.key === main)!.label : "-"}</td>
                <td className="px-3 py-2 text-right text-xs">{formatPaise(p.mrp)}</td>
                <td className="px-3 py-2 text-right text-xs font-semibold">{formatPaise(p.price)}</td>
                <td className={`px-3 py-2 text-right text-xs ${p.stock <= 0 ? "text-danger" : ""}`}>{p.stock}</td>
                <td className="px-3 py-2 text-xs text-warning">{issues.join(", ") || <span className="text-success">complete</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/admin/ai-management/products">) {
  return (
    <StaffOnly module="whatsapp">
      <Content searchParams={props.searchParams} />
    </StaffOnly>
  );
}
