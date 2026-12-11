import type { Metadata } from "next";
import { Suspense } from "react";
import { CheckoutView } from "@/components/store/checkout/checkout-view";
import { PageHero } from "@/components/store/page-hero";
import { Container } from "@/components/store/section";
import { Skeleton } from "@/components/ui/skeleton";
import { getAddresses } from "@/features/account/queries";
import { getCurrentUser } from "@/features/auth/session";
import { getAllProducts } from "@/features/catalog/queries";
import { codBlockedVariantIds, noAdvanceVariantIds, getCheckoutSettings } from "@/features/orders/checkout";
import { activeStoreKey } from "@/features/orders/store-mode";
import { isSupabaseConfigured } from "@/lib/env";
import { getRazorpayConfig } from "@/lib/razorpay";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

async function Checkout({ buyNow, pay }: { buyNow: boolean; pay?: "razorpay" | "cod" }) {
  if (!isSupabaseConfigured) return <p className="text-sm text-muted-foreground">Online ordering opens soon. Please order on WhatsApp from your cart.</p>;
  const here = buyNow ? `/checkout?buy=1${pay ? `&pay=${pay === "cod" ? "cod" : "online"}` : ""}` : "/checkout";
  // No sign-in wall: a new customer types name, mobile and address here (guest checkout).
  const user = await getCurrentUser();
  const supabase = await createClient();
  const [addresses, settings, profileRes, all, storeKey] = await Promise.all([
    user ? getAddresses() : Promise.resolve([]),
    getCheckoutSettings(),
    user ? supabase.from("profiles").select("full_name, customer_code, phone").eq("id", user.id).maybeSingle() : Promise.resolve({ data: null }),
    getAllProducts(),
    activeStoreKey(),
  ]);
  const noCodVariants = codBlockedVariantIds(all, settings);
  const noAdvanceVariants = settings.codAdvance ? await noAdvanceVariantIds(all) : [];
  const codFees = Object.fromEntries(all.filter((p) => p.codFee).flatMap((p) => p.variants.map((v) => [v.id, p.codFee!])));
  const p = profileRes.data as { full_name: string | null; customer_code: string | null; phone: string | null } | null;
  const storeMode = storeKey !== null;

  const rzp = getRazorpayConfig();
  return (
    <CheckoutView
      addresses={addresses}
      settings={settings}
      customer={{ name: p?.full_name ?? user?.fullName ?? "Customer", code: p?.customer_code ?? "", phone: p?.phone ?? "" }}
      onlineEnabled={rzp !== null}
      testMode={rzp?.mode === "test"}
      mode={buyNow ? "buynow" : "cart"}
      initialMethod={pay}
      noCodVariants={noCodVariants}
      codFees={codFees}
      codAdvance={storeMode ? 0 : settings.codAdvance}
      noAdvanceVariants={noAdvanceVariants}
      guest={!user}
      signInHref={`/login?next=${encodeURIComponent(here)}`}
      storeMode={storeMode}
    />
  );
}

async function CheckoutFromParams({ searchParams }: { searchParams: PageProps<"/checkout">["searchParams"] }) {
  const q = await searchParams;
  return <Checkout buyNow={q.buy === "1"} pay={q.pay === "cod" ? "cod" : q.pay === "online" ? "razorpay" : undefined} />;
}

export default function CheckoutPage(props: PageProps<"/checkout">) {
  return (
    <>
      <PageHero title="Checkout" crumbs={[{ name: "Home", href: "/" }, { name: "Cart", href: "/cart" }, { name: "Checkout" }]} />
      <Container className="py-10 sm:py-12">
        <Suspense fallback={<Skeleton className="h-96 rounded-2xl" />}>
          <CheckoutFromParams searchParams={props.searchParams} />
        </Suspense>
      </Container>
    </>
  );
}
