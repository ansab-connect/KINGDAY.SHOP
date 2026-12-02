import type { Metadata } from "next";
import { getCompany } from "@/features/company";
import { instagramUrl } from "@/features/company-shared";
import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { PageHero } from "@/components/store/page-hero";
import { Container } from "@/components/store/section";
import { whatsappLink } from "@/config/storefront";

export const metadata: Metadata = {
  title: "Contact Us",
  description: "Get in touch with KING DAY for product advice, orders and support.",
  alternates: { canonical: "/contact" },
};

export default async function ContactPage() {
  const company = await getCompany();
  const wa = whatsappLink("Hi KING DAY, I'd like some help choosing a product.", company.whatsapp);
  const channels = [
    wa && { icon: MessageCircle, label: "WhatsApp", value: company.whatsappDisplay, href: wa, external: true },
    company.phone && { icon: Phone, label: "Phone", value: company.phone, href: `tel:${company.phone}` },
    company.email && { icon: Mail, label: "Email", value: company.email, href: `mailto:${company.email}` },
    company.address && { icon: MapPin, label: "Visit", value: company.address, href: company.maps_url || undefined, external: true },
    company.hours && { icon: Clock, label: "Working hours", value: company.hours },
  ].filter(Boolean) as { icon: typeof Phone; label: string; value: string; href?: string; external?: boolean }[];
  const social = [
    company.instagram && { label: "Instagram", href: instagramUrl(company.instagram) },
    company.facebook && { label: "Facebook", href: company.facebook },
    company.youtube && { label: "YouTube", href: company.youtube },
    company.linkedin && { label: "LinkedIn", href: company.linkedin },
    company.x && { label: "X", href: company.x },
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <>
      <PageHero
        title="Contact us"
        description="Questions about a ride, sizing or an order? We're happy to help."
        crumbs={[{ name: "Home", href: "/" }, { name: "Contact" }]}
      />
      <Container className="py-12 sm:py-16">
        {channels.length ? (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {channels.map((c) => {
              const inner = (
                <>
                  <span className="grid size-11 place-items-center rounded-xl bg-royal text-gold"><c.icon aria-hidden className="size-5" /></span>
                  <p className="mt-4 text-sm text-muted-foreground">{c.label}</p>
                  <p className="mt-1 font-heading font-semibold text-deep">{c.value}</p>
                </>
              );
              return (
                <li key={c.label}>
                  {c.href ? (
                    <a href={c.href} {...(c.external ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="block h-full rounded-2xl border p-6 transition-shadow hover:shadow-lift">{inner}</a>
                  ) : (
                    <div className="h-full rounded-2xl border p-6">{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="max-w-xl rounded-2xl border border-dashed p-8">
            <Clock aria-hidden className="size-7 text-royal" />
            <p className="mt-4 font-heading text-lg font-semibold text-deep">Contact details are on their way</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Our phone, WhatsApp and email details will be published here before launch.
            </p>
          </div>
        )}
        {company.maps_url ? (
          <a href={company.maps_url} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-royal px-6 text-sm font-semibold text-white hover:bg-royal-800">
            <MapPin aria-hidden className="size-4" /> Open in Google Maps
          </a>
        ) : null}
        {social.length ? (
          <div className="mt-8">
            <p className="font-heading font-semibold text-deep">Follow us</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {social.map((x) => (
                <li key={x.label}><a href={x.href} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-full border px-4 py-1.5 text-sm font-semibold text-royal hover:bg-royal-50">{x.label}</a></li>
              ))}
            </ul>
          </div>
        ) : null}
      </Container>
    </>
  );
}
