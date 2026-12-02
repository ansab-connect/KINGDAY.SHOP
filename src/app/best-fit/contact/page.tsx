import type { Metadata } from "next";
import { Suspense } from "react";
import { Clock3, Mail } from "lucide-react";
import { ContactButtons, SupportStrip } from "@/components/best-fit-site/site";
import { Skeleton } from "@/components/ui/skeleton";
import { bfUrl } from "@/config/best-fit";
import { getBestFitContact } from "@/features/best-fit/site";

export const metadata: Metadata = {
  title: "Contact BEST FIT Service",
  description: "Call, WhatsApp or email the BEST FIT service team in Calicut, book a service or find the nearby service centre.",
  alternates: { canonical: bfUrl("contact") },
};

async function Details() {
  const c = await getBestFitContact();
  return (
    <>
      <ContactButtons contact={c} />
      <div className="grid gap-3 sm:grid-cols-2">
        {c.email ? <a href={`mailto:${c.email}`} className="flex items-center gap-3 rounded-2xl border bg-white p-4 shadow-card"><Mail aria-hidden className="size-5 text-[#4B0082]" /><span><span className="block text-xs text-muted-foreground">Email</span><span className="font-semibold text-deep">{c.email}</span></span></a> : null}
        {c.hours ? <p className="flex items-center gap-3 rounded-2xl border bg-white p-4 shadow-card"><Clock3 aria-hidden className="size-5 text-[#4B0082]" /><span><span className="block text-xs text-muted-foreground">Hours</span><span className="font-semibold text-deep">{c.hours}</span></span></p> : null}
      </div>
      <SupportStrip contact={c} />
    </>
  );
}

export default function BestFitContactPage() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 pb-14">
      <div>
        <h1 className="font-heading text-3xl font-extrabold text-deep sm:text-4xl">Contact BEST FIT</h1>
        <p className="mt-2 text-muted-foreground">Questions about a repair, warranty or a booking? Call or WhatsApp the service team.</p>
      </div>
      <Suspense fallback={<Skeleton className="h-40 rounded-3xl" />}><Details /></Suspense>
    </div>
  );
}
