import type { Metadata } from "next";
import { Suspense } from "react";
import { CentreCard, SupportStrip } from "@/components/best-fit-site/site";
import { Skeleton } from "@/components/ui/skeleton";
import { bfUrl } from "@/config/best-fit";
import { getBestFitContact, getServiceCentres } from "@/features/best-fit/site";

export const metadata: Metadata = {
  title: "Nearby Service Centre – BEST FIT Service in Calicut",
  description: "Official BEST FIT service centre in Calicut: address, opening hours, map, directions, call and WhatsApp.",
  alternates: { canonical: bfUrl("service-centre") },
};

async function Centres() {
  const [centres, contact] = await Promise.all([getServiceCentres(), getBestFitContact()]);
  return (
    <>
      {centres.length ? centres.map((c) => <CentreCard key={c.id} centre={c} contact={contact} headingLevel={2} />) : <p className="rounded-2xl border bg-white p-6 text-sm text-muted-foreground">Service centre details are being updated. Please call or WhatsApp us.</p>}
      <SupportStrip contact={contact} />
    </>
  );
}

export default function ServiceCentrePage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 pb-14">
      <div>
        <h1 className="font-heading text-3xl font-extrabold text-deep sm:text-4xl">Nearby Service Centre</h1>
        <p className="mt-2 text-muted-foreground">Bring your electric jeep, ride-on car, bike, scooter or bicycle to the official BEST FIT service centre, or book home service.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-80 rounded-3xl" />}><Centres /></Suspense>
    </div>
  );
}
