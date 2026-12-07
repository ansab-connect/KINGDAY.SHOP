import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { AffiliatesManager, type Aff, type Commission, type Rate } from "@/components/admin/affiliates/affiliates-manager";
import { getAllProducts } from "@/features/catalog/queries";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Affiliates" };

async function Content() {
  const supabase = await createClient();
  const [{ data: affs }, { data: rates }, { data: comms }, { data: cats }, products] = await Promise.all([
    supabase.from("affiliates").select("id, code, name, phone, upi_id, default_percent, clicks, is_active, created_at").order("created_at", { ascending: false }),
    supabase.from("affiliate_rates").select("id, affiliate_id, scope, ref_id, percent"),
    supabase.from("affiliate_commissions").select("id, affiliate_id, order_id, product_name, base, percent, commission, status, created_at").order("created_at", { ascending: false }).limit(500),
    supabase.from("categories").select("id, name").order("name"),
    getAllProducts(),
  ]);
  return (
    <>
      <PageHeader title="Affiliates" description="Create an affiliate ID, share their link, and set commission by product or category. Website orders from their link (30 days) earn commission automatically; cancelled/returned orders earn nothing." />
      <AffiliatesManager
        affiliates={(affs ?? []) as Aff[]}
        rates={(rates ?? []) as Rate[]}
        commissions={(comms ?? []) as Commission[]}
        categories={(cats ?? []) as { id: string; name: string }[]}
        products={products.map((p) => ({ id: p.id, name: p.name }))}
      />
    </>
  );
}

export default function Page() {
  return (
    <StaffOnly module="coupons">
      <Content />
    </StaffOnly>
  );
}
