import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MapPin, MessageCircle, Truck } from "lucide-react";
import { PageHero } from "@/components/store/page-hero";
import { ProductGrid } from "@/components/store/product-card";
import { Container, SectionHeading } from "@/components/store/section";
import { SeoLocalBlock } from "@/components/store/seo-local-block";
import { getCompany } from "@/features/company";
import { getBestsellers, getCategories } from "@/features/catalog/queries";
import { PLACES, placeBySlug, placeLabel } from "@/features/marketing/places";
import { GOOGLE_MAPS_URL } from "@/lib/seo";

export function generateStaticParams() {
  return PLACES.map((p) => ({ place: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/kids-shop/[place]">): Promise<Metadata> {
  const p = placeBySlug((await params).place);
  if (!p) return { title: "Not found" };
  const where = placeLabel(p);
  const title = p.km === 0
    ? `Kids Shop in Calicut (Kozhikode) – Electric Cars, Jeeps, Cycles & Toys`
    : `Kids Shop for ${where} – Electric Cars, Cycles & Toys, Delivered`;
  const description = p.km === 0
    ? `KING DAY, Chalapuram, Kozhikode (Calicut): kids electric jeeps, ride-on cars, kids electric cycles, bicycles and toys. Visit the store or order online.`
    : `Kids electric jeeps, ride-on cars, electric cycles, bicycles and toys delivered to ${where}, ${p.towns.slice(0, 3).join(", ")}. From KING DAY, Kozhikode – about ${p.km} km away.`;
  return { title: { absolute: `${title} | KING DAY` }, description, alternates: { canonical: `/kids-shop/${p.slug}` }, openGraph: { title, description } };
}

export default async function PlacePage({ params }: PageProps<"/kids-shop/[place]">) {
  const p = placeBySlug((await params).place);
  if (!p) notFound();
  const [company, categories, best] = await Promise.all([getCompany(), getCategories(), getBestsellers(8)]);
  const wa = company.whatsapp.replace(/\D/g, "");
  const home = p.km === 0;
  const others = PLACES.filter((o) => o.slug !== p.slug);

  return (
    <>
      <PageHero
        title={home ? "Kids Shop in Calicut (Kozhikode)" : `Kids Electric Cars, Cycles & Toys for ${p.name}`}
        description={
          home
            ? "Kids electric jeeps, ride-on cars, electric bikes and cycles, bicycles, scooters and toys – at our Chalapuram store and online."
            : `Shop online from KING DAY, Kozhikode and get it delivered in ${p.name} (${p.ml}). About ${p.km} km from our store.`
        }
        crumbs={[{ name: "Home", href: "/" }, { name: "Kids shop in Kerala", href: "/kids-shop/kozhikode" }, { name: p.name }]}
      />
      <Container className="py-8 sm:py-12">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border bg-white p-5">
            <MapPin aria-hidden className="size-5 text-royal" />
            <p className="mt-2 font-semibold text-deep">{home ? "Visit our store" : `${p.km} km from our Calicut store`}</p>
            <p className="mt-1 text-sm text-muted-foreground">{company.address}</p>
            <a href={company.maps_url || GOOGLE_MAPS_URL} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-semibold text-royal hover:underline">Get directions</a>
          </div>
          <div className="rounded-2xl border bg-white p-5">
            <Truck aria-hidden className="size-5 text-royal" />
            <p className="mt-2 font-semibold text-deep">{home ? "Home delivery in Calicut" : `Delivery to ${p.name}`}</p>
            <p className="mt-1 text-sm text-muted-foreground">We deliver to {p.towns.join(", ")} and all of {p.name}. Free delivery on online payment.</p>
          </div>
          <div className="rounded-2xl border bg-white p-5">
            <MessageCircle aria-hidden className="size-5 text-royal" />
            <p className="mt-2 font-semibold text-deep">Ask us on WhatsApp</p>
            <p className="mt-1 text-sm text-muted-foreground">Photos, videos, price and the right size for your child&apos;s age.</p>
            {wa ? <a href={`https://wa.me/${wa}?text=${encodeURIComponent(`Hi KING DAY, I'm from ${p.name}.`)}`} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-semibold text-royal hover:underline">Chat now</a> : null}
          </div>
        </div>

        <h2 className="mt-10 font-heading text-xl font-bold text-deep">Shop by category{home ? "" : ` – delivered to ${p.name}`}</h2>
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {categories.map((c) => (
            <li key={c.slug}>
              <Link href={`/categories/${c.slug}`} className="block rounded-xl border bg-white px-4 py-3 text-sm font-semibold text-deep hover:border-royal hover:text-royal">
                {c.name}
              </Link>
            </li>
          ))}
        </ul>

        {best.length ? (
          <div className="mt-12">
            <SectionHeading eyebrow="Popular" title={`Bestsellers ${home ? "in Calicut" : `for ${p.name}`}`} />
            <div className="mt-6"><ProductGrid products={best} /></div>
          </div>
        ) : null}

        <SeoLocalBlock keyword="Kids Electric Cars, Cycles & Toys" />

        <nav aria-label="Other places we deliver to" className="mt-10 text-sm">
          <p className="font-semibold text-deep">We also deliver to</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {others.map((o) => (
              <li key={o.slug}><Link href={`/kids-shop/${o.slug}`} className="inline-flex rounded-full border bg-white px-3 py-1.5 hover:border-royal hover:text-royal">Kids shop {placeLabel(o)}</Link></li>
            ))}
          </ul>
        </nav>
      </Container>
    </>
  );
}
