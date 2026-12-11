import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Container } from "@/components/store/section";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/features/auth/session";
import { getAllProducts } from "@/features/catalog/queries";
import { formatPaise } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Partner Store", robots: { index: false, follow: false } };

const SITE = "https://www.kingday.in";
type Partner = { id: string; code: string; name: string; default_percent: number; earn_on: "all" | "category" | "product"; upi_id: string | null; clicks: number };
type Comm = { id: string; order_id: string; product_name: string; base: number; percent: number; commission: number; status: string; created_at: string };

/** Partner portal: the partner signs in with mobile + password (set by the shop) and sees their sales, commission, link and partner prices. */
async function Portal() {
  const user = await requireUser("/partner");
  const supabase = await createClient();
  const { data: p } = await supabase.from("affiliates").select("id, code, name, default_percent, earn_on, upi_id, clicks").eq("user_id", user.id).eq("is_active", true).maybeSingle();
  if (!p) {
    return (
      <Container className="py-16 text-center">
        <h1 className="font-heading text-2xl font-bold text-deep">Partner Store</h1>
        <p className="mt-3 text-muted-foreground">This account is not a KING DAY partner yet. Please contact the shop.</p>
      </Container>
    );
  }
  const partner = p as Partner;
  const [{ data: comms }, { data: rates }, { data: prices }, products] = await Promise.all([
    supabase.from("affiliate_commissions").select("id, order_id, product_name, base, percent, commission, status, created_at").eq("affiliate_id", partner.id).order("created_at", { ascending: false }).limit(300),
    supabase.from("affiliate_rates").select("affiliate_id, scope, ref_id, percent"),
    supabase.from("products").select("id, partner_price").not("partner_price", "is", null).limit(5000),
    getAllProducts(),
  ]);
  const list = (comms ?? []) as Comm[];
  const live = list.filter((c) => c.status !== "cancelled");
  const sum = (st: string) => list.filter((c) => c.status === st).reduce((t, c) => t + c.commission, 0);
  const partnerPrice = new Map(((prices ?? []) as { id: string; partner_price: number }[]).map((r) => [r.id, r.partner_price]));
  const rules = (rates ?? []) as { affiliate_id: string | null; scope: string; ref_id: string; percent: number }[];
  // Percent for a product: product rule > category rule > default (only rules when the partner earns on chosen items).
  const pctFor = (id: string) => {
    const forProduct = (who: string | null) => rules.find((r) => r.affiliate_id === who && r.scope === "product" && r.ref_id === id);
    const prod = partner.earn_on !== "category" ? (forProduct(partner.id) ?? forProduct(null)) : undefined;
    if (prod) return Number(prod.percent);
    return partner.earn_on === "all" ? Number(partner.default_percent) : null;
  };
  const shown = products
    .map((x) => ({ x, pct: pctFor(x.id), pp: partnerPrice.get(x.id) ?? null }))
    .filter((r) => partner.earn_on === "all" || r.pct !== null || r.pp !== null)
    .sort((a, b) => (b.pp !== null ? 1 : 0) - (a.pp !== null ? 1 : 0) || a.x.name.localeCompare(b.x.name));
  const link = `${SITE}/?ref=${partner.code}`;

  return (
    <Container className="flex flex-col gap-6 py-8">
      <header>
        <p className="text-xs font-semibold tracking-[0.2em] text-royal uppercase">KING DAY Partner Store</p>
        <h1 className="font-heading text-2xl font-bold text-deep">Hi {partner.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Partner ID <b>{partner.code}</b> · Commission on {partner.earn_on === "all" ? "the whole website" : partner.earn_on === "category" ? "chosen categories" : "chosen products"}</p>
      </header>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ["Orders", String(new Set(live.map((c) => c.order_id)).size)],
          ["Link clicks", String(partner.clicks)],
          ["Pending", formatPaise(sum("pending"))],
          ["Approved (to be paid)", formatPaise(sum("approved"))],
          ["Paid to you", formatPaise(sum("paid"))],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border bg-white p-4"><p className="text-xs text-muted-foreground">{k}</p><p className="font-heading text-lg font-bold text-deep">{v}</p></div>
        ))}
      </section>

      <section className="rounded-2xl border bg-white p-4">
        <h2 className="font-heading font-semibold text-deep">Your link</h2>
        <p className="mt-1 text-sm text-muted-foreground">Share this link, or add <b>?ref={partner.code}</b> to any product page. Orders within 30 days earn you commission.</p>
        <input readOnly value={link} className="mt-2 h-10 w-full rounded-lg border bg-muted/30 px-3 font-mono text-sm" />
      </section>

      <section className="rounded-2xl border bg-white">
        <h2 className="p-4 font-heading font-semibold text-deep">Products &amp; partner prices</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr><th className="p-3">Product</th><th className="p-3">Website price</th><th className="p-3">Partner price</th><th className="p-3">Commission</th><th className="p-3">Share</th></tr></thead>
            <tbody>
              {shown.map(({ x, pct, pp }) => (
                <tr key={x.id} className="border-t">
                  <td className="p-3"><Link href={`/products/${x.slug}`} className="font-medium text-deep hover:text-royal">{x.name}</Link></td>
                  <td className="p-3 tabular-nums">{formatPaise(x.price)}</td>
                  <td className="p-3 font-semibold tabular-nums">{pp !== null ? formatPaise(pp) : "—"}</td>
                  <td className="p-3">{pct !== null ? `${pct}%` : "As per category"}</td>
                  <td className="p-3"><span className="font-mono text-xs">/products/{x.slug}?ref={partner.code}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border bg-white">
        <h2 className="p-4 font-heading font-semibold text-deep">Your sales</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left"><tr><th className="p-3">Date</th><th className="p-3">Product</th><th className="p-3">Sale</th><th className="p-3">%</th><th className="p-3">Commission</th><th className="p-3">Status</th></tr></thead>
            <tbody>
              {list.length ? list.map((c) => (
                <tr key={c.id} className="border-t">
                  <td className="p-3 text-xs">{c.created_at.slice(0, 10)}</td><td className="p-3">{c.product_name}</td><td className="p-3 tabular-nums">{formatPaise(c.base)}</td>
                  <td className="p-3">{c.percent}%</td><td className="p-3 font-semibold tabular-nums">{formatPaise(c.commission)}</td><td className="p-3 capitalize">{c.status}</td>
                </tr>
              )) : <tr><td colSpan={6} className="p-6 text-center text-muted-foreground">No sales yet. Share your link to start earning.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {partner.upi_id ? <p className="text-xs text-muted-foreground">Payouts go to UPI {partner.upi_id}.</p> : null}
    </Container>
  );
}

export default function PartnerPage() {
  return (
    <Suspense fallback={<Container className="py-12"><Skeleton className="h-96 w-full rounded-2xl" /></Container>}>
      <Portal />
    </Suspense>
  );
}
