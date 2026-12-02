import type { Metadata } from "next";
import { Suspense } from "react";
import { BadgeCheck, ClipboardCheck, HardHat, Home, ShieldCheck, Store, Wrench } from "lucide-react";
import { CentreCard, ContactButtons, JsonLd, SupportStrip } from "@/components/best-fit-site/site";
import { Skeleton } from "@/components/ui/skeleton";
import { bestFitSite, bfUrl } from "@/config/best-fit";
import { getBestFitContact, getBestFitStats, getServiceCentres } from "@/features/best-fit/site";

export const metadata: Metadata = {
  title: { absolute: "BEST FIT – Electric Vehicle & Bicycle Service in Calicut | Jeep, Bike, Scooter & Cycle Repair" },
  description: bestFitSite.description,
  alternates: { canonical: bfUrl() },
  openGraph: { title: "BEST FIT – Electric Vehicle & Bicycle Service in Calicut", description: bestFitSite.description, url: bfUrl() },
};

const FAQS = [
  { q: "What does BEST FIT service?", a: "Electric jeeps and ride-on cars, electric bikes and scooters, bicycles for all ages: batteries, chargers, motors, remotes, wiring, brakes, tyres and full safety checks." },
  { q: "Do you come home?", a: "Yes. Book Home Service and a BEST FIT technician visits you in Kozhikode and nearby areas. You can also bring it to the BEST FIT Service Centre in Calicut." },
  { q: "Is warranty service available?", a: "Products under warranty get warranty service as per the warranty terms. Out-of-warranty (paid) service is available for any ride-on, e-bike or cycle, and the price is told before any repair." },
  { q: "How do I book?", a: "Press Book a Service, choose the product and the problem, and pick home or service centre. You can also call or WhatsApp us." },
];

async function StatsBlock() {
  const s = await getBestFitStats();
  if (!s.items.length) return null;
  return (
    <section aria-label="BEST FIT in numbers" className="mx-auto max-w-6xl px-4">
      <dl className="grid grid-cols-2 gap-3 rounded-3xl border bg-white p-4 shadow-card sm:grid-cols-3 lg:grid-cols-6">
        {s.items.map((i) => (
          <div key={i.key} className="rounded-2xl bg-royal-50/60 p-3 text-center">
            <dd className="font-heading text-2xl font-extrabold text-[#4B0082] sm:text-3xl">{i.shown.toLocaleString("en-IN")}{i.suffix}</dd>
            <dt className="mt-1 text-xs font-medium text-muted-foreground sm:text-sm">{i.label}{i.demo && i.source === "manual" ? " *" : ""}</dt>
          </div>
        ))}
      </dl>
      {s.hasDemo ? <p className="mt-2 text-center text-xs text-muted-foreground">* {s.note}</p> : null}
    </section>
  );
}

async function CentreBlock() {
  const [centres, contact] = await Promise.all([getServiceCentres(), getBestFitContact()]);
  return (
    <section id="service-centre" aria-labelledby="centre-h" className="mx-auto flex max-w-6xl flex-col gap-4 px-4">
      <h2 id="centre-h" className="font-heading text-2xl font-bold text-deep sm:text-3xl">Nearby Service Centre</h2>
      {centres.length ? centres.map((c) => <CentreCard key={c.id} centre={c} contact={contact} />) : <p className="rounded-2xl border bg-white p-6 text-sm text-muted-foreground">Service centre details are being updated. Please call or WhatsApp us.</p>}
    </section>
  );
}

async function HeroButtons() {
  return <ContactButtons contact={await getBestFitContact()} className="mt-6" />;
}

async function Structured() {
  const [centres, contact] = await Promise.all([getServiceCentres(), getBestFitContact()]);
  const c = centres[0];
  return (
    <JsonLd
      data={[
        {
          "@context": "https://schema.org",
          "@type": "LocalBusiness",
          "@id": `${bfUrl()}#business`,
          name: "BEST FIT Service Centre",
          description: bestFitSite.description,
          url: bfUrl(),
          telephone: contact.phone || undefined,
          email: contact.email || undefined,
          parentOrganization: { "@type": "Organization", name: "MOTHERBITS Technologies" },
          address: c ? { "@type": "PostalAddress", streetAddress: c.address, addressLocality: c.town || "Kozhikode", addressRegion: "Kerala", addressCountry: "IN" } : undefined,
          geo: c?.latitude != null && c.longitude != null ? { "@type": "GeoCoordinates", latitude: c.latitude, longitude: c.longitude } : undefined,
          hasMap: c?.maps_url || undefined,
          openingHours: c?.working_hours || contact.hours || undefined,
          areaServed: ["Kozhikode", "Calicut", "Kerala"],
          knowsAbout: bestFitSite.keywords,
        },
        { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
      ]}
    />
  );
}

export default function BestFitHome() {
  return (
    <div className="flex flex-col gap-14 pb-14">
      <Suspense fallback={null}><Structured /></Suspense>
      <section className="bg-gradient-to-br from-[#4B0082] via-royal-800 to-deep text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:py-20 lg:grid-cols-[1.4fr_1fr] lg:items-center">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-gold"><BadgeCheck aria-hidden className="size-4" /> Service by MOTHERBITS Technologies</p>
            <h1 className="mt-4 font-heading text-3xl leading-tight font-extrabold sm:text-5xl">Electric Vehicle &amp; Bicycle Service in Calicut</h1>
            <p className="mt-4 max-w-xl text-base text-white/80 sm:text-lg">BEST FIT repairs and services electric jeeps, ride-on cars, electric bikes, scooters and bicycles for all ages. Warranty and paid service, at our service centre or at your home.</p>
            <Suspense fallback={<Skeleton className="mt-6 h-12 w-80 rounded-full bg-white/20" />}><HeroButtons /></Suspense>
          </div>
          <ul className="grid grid-cols-2 gap-3 text-sm">
            {[
              { icon: ShieldCheck, t: "Warranty service" },
              { icon: Wrench, t: "Paid repairs" },
              { icon: Home, t: "Home service" },
              { icon: Store, t: "Service centre" },
              { icon: HardHat, t: "Trained technicians" },
              { icon: ClipboardCheck, t: "Price before repair" },
            ].map((x) => (
              <li key={x.t} className="flex items-center gap-2 rounded-2xl bg-white/10 p-3 font-semibold"><x.icon aria-hidden className="size-5 text-gold" /> {x.t}</li>
            ))}
          </ul>
        </div>
      </section>

      <Suspense fallback={<div className="mx-auto h-28 w-full max-w-6xl px-4"><Skeleton className="h-full rounded-3xl" /></div>}><StatsBlock /></Suspense>

      <section id="support" aria-labelledby="help-h" className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4">
        <h2 id="help-h" className="font-heading text-2xl font-bold text-deep sm:text-3xl">Contact Support</h2>
        <Suspense fallback={null}><SupportBlock /></Suspense>
      </section>

      <Suspense fallback={<div className="mx-auto h-80 w-full max-w-6xl px-4"><Skeleton className="h-full rounded-3xl" /></div>}><CentreBlock /></Suspense>


      <section aria-labelledby="faq-h" className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4">
        <h2 id="faq-h" className="font-heading text-2xl font-bold text-deep sm:text-3xl">Questions</h2>
        {FAQS.map((f) => (
          <details key={f.q} className="rounded-2xl border bg-white p-4 shadow-card">
            <summary className="cursor-pointer font-semibold text-deep">{f.q}</summary>
            <p className="mt-2 text-sm text-muted-foreground">{f.a}</p>
          </details>
        ))}
      </section>
    </div>
  );
}

async function SupportBlock() {
  return <SupportStrip contact={await getBestFitContact()} />;
}
