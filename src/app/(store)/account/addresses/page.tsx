import type { Metadata } from "next";
import { Suspense } from "react";
import { MapPin } from "lucide-react";
import { AddressBook } from "@/components/store/account/account-forms";
import { AccountShell } from "@/components/store/account/account-shell";
import { BillingAddressForm } from "@/components/store/account/billing-address-form";
import { ComingSoon } from "@/components/store/coming-soon";
import { Container } from "@/components/store/section";
import { Skeleton } from "@/components/ui/skeleton";
import { getAddresses } from "@/features/account/queries";
import { billingAddressSchema } from "@/features/account/billing-address";
import { requireUser } from "@/features/auth/session";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "My Addresses", robots: { index: false } };

async function AddressesContent() {
  const user = await requireUser("/account/addresses");
  const supabase = await createClient();
  const [addresses, { data: prof, error }] = await Promise.all([getAddresses(), supabase.from("profiles").select("billing_address").eq("id", user.id).maybeSingle()]);
  const saved = billingAddressSchema.safeParse((prof as { billing_address?: unknown } | null)?.billing_address);
  return (
    <AccountShell active="/account/addresses" title="Saved addresses">
      {/* Billing address needs database update 0056; until then the card is hidden. */}
      {error ? null : <div className="mb-6"><BillingAddressForm initial={saved.success ? saved.data : null} /></div>}
      <h2 className="mb-3 font-heading font-semibold text-deep">Delivery addresses</h2>
      <AddressBook addresses={addresses} />
    </AccountShell>
  );
}

export default function AddressesPage() {
  if (!isSupabaseConfigured) {
    return <ComingSoon icon={MapPin} title="Saved addresses" body="Saved addresses will be available once customer accounts are connected." />;
  }
  return (
    <Suspense fallback={<Container className="py-12"><Skeleton className="h-72 w-full rounded-2xl" /></Container>}>
      <AddressesContent />
    </Suspense>
  );
}
