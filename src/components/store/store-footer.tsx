import Link from "next/link";
import { PLACES, placeLabel } from "@/features/marketing/places";
import { getCompany } from "@/features/company";
import { instagramUrl } from "@/features/company-shared";
import { ldScript, siteJsonLd } from "@/lib/seo";
import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { L } from "@/components/i18n/lang";
import { InstallAppButton } from "@/components/pwa/install-app";
import { Container } from "@/components/store/section";
import { productCategories, siteConfig } from "@/config/site";
import { whatsappLink } from "@/config/storefront";

const companyLinks = [
  { title: <L en="About Us" ml="ഞങ്ങളെക്കുറിച്ച്" />, href: "/about" },
  { title: <L en="Contact" ml="ബന്ധപ്പെടുക" />, href: "/contact" },
  { title: <L en="Track Order" ml="ഓർഡർ ട്രാക്ക് ചെയ്യുക" />, href: "/track" },
  { title: <L en="Offers" ml="ഓഫറുകൾ" />, href: "/offers" },
  { title: <L en="BEST FIT Service Centre" ml="BEST FIT സർവീസ് സെന്റർ" />, href: "/best-fit" },
  { title: <L en="Book a Service" ml="സർവീസ് ബുക്ക് ചെയ്യുക" />, href: "/book-service" },
  { title: <L en="My Account" ml="എന്റെ അക്കൗണ്ട്" />, href: "/account" },
  { title: <L en="Track Order" ml="ഓർഡർ ട്രാക്ക് ചെയ്യുക" />, href: "/account/orders" },
];

const policyLinks = [
  { title: <L en="Shipping Policy" ml="ഷിപ്പിംഗ് നയം" />, href: "/policies/shipping" },
  { title: <L en="Returns & Refunds" ml="റിട്ടേൺ & റീഫണ്ട്" />, href: "/policies/returns" },
  { title: <L en="Warranty Policy" ml="വാറന്റി നയം" />, href: "/policies/warranty" },
  { title: <L en="Privacy Policy" ml="സ്വകാര്യതാ നയം" />, href: "/policies/privacy" },
  { title: <L en="Terms of Service" ml="സേവന നിബന്ധനകൾ" />, href: "/policies/terms" },
];

export async function StoreFooter() {
  const company = await getCompany();
  const wa = whatsappLink("Hi KING DAY, I have a question.", company.whatsapp);
  const social = [
    company.instagram && { label: "Instagram", href: instagramUrl(company.instagram) },
    company.facebook && { label: "Facebook", href: company.facebook },
    company.youtube && { label: "YouTube", href: company.youtube },
    company.linkedin && { label: "LinkedIn", href: company.linkedin },
    company.x && { label: "X", href: company.x },
  ].filter(Boolean) as { label: string; href: string }[];

  return (
    <>
    <script type="application/ld+json" dangerouslySetInnerHTML={ldScript(siteJsonLd(company))} />
    <footer className="mt-auto bg-deep text-white">
      <div aria-hidden className="gold-rule h-px" />
      <Container className="grid grid-cols-2 gap-x-6 gap-y-7 py-8 sm:gap-10 sm:py-12 lg:grid-cols-[1.4fr_1fr_1fr_1fr] lg:py-16">
        <div className="col-span-2 lg:col-span-1">
          <Logo tone="light" showTagline />
          <InstallAppButton tone="dark" className="mt-4" />
          <p className="mt-4 hidden max-w-xs text-sm leading-relaxed text-white/65 sm:block">{siteConfig.description}</p>
          <ul className="mt-4 grid gap-2 text-sm text-white/75 sm:mt-6 sm:flex sm:flex-col sm:gap-2.5">
            {company.phone ? (
              <li className="flex items-center gap-2.5"><Phone aria-hidden className="size-4 text-gold" /><a href={`tel:${company.phone}`} className="hover:text-white">{company.phone}</a></li>
            ) : null}
            {company.email ? (
              <li className="flex items-center gap-2.5"><Mail aria-hidden className="size-4 text-gold" /><a href={`mailto:${company.email}`} className="hover:text-white">{company.email}</a></li>
            ) : null}
            {wa ? (
              <li className="flex items-center gap-2.5"><MessageCircle aria-hidden className="size-4 text-gold" /><a href={wa} target="_blank" rel="noopener noreferrer" className="hover:text-white"><L en="Chat on WhatsApp" ml="WhatsApp-ൽ ചാറ്റ് ചെയ്യുക" /></a></li>
            ) : null}
            {company.address ? (
              <li className="flex items-start gap-2.5"><MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-gold" />{company.maps_url ? <a href={company.maps_url} target="_blank" rel="noopener noreferrer" className="hover:text-white">{company.address}</a> : <span>{company.address}</span>}</li>
            ) : null}
            {company.hours ? (
              <li className="flex items-start gap-2.5"><Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-gold" /><span>{company.hours}</span></li>
            ) : null}
          </ul>
        </div>

        <FooterColumn title={<L en="Shop" ml="ഷോപ്പ്" />} links={productCategories.map((c) => ({ title: c.name, href: `/categories/${c.slug}` }))} />
        <FooterColumn title={<L en="Company" ml="കമ്പനി" />} links={companyLinks} />
        <div className="col-span-2 sm:col-span-1">
          <FooterColumn title={<L en="Policies" ml="നയങ്ങൾ" />} links={policyLinks} />
          {social.length ? (
            <div className="mt-8">
              <p className="font-heading text-sm font-semibold tracking-wide text-gold"><L en="Follow us" ml="ഞങ്ങളെ പിന്തുടരൂ" /></p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {social.map((s) => (
                  <li key={s.label}>
                    <a href={s.href} target="_blank" rel="noopener noreferrer" className="inline-flex rounded-full border border-white/15 px-3 py-1.5 text-xs text-white/80 hover:border-gold hover:text-white">
                      {s.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </Container>
      <Container className="pb-6">
        <nav aria-label="Kids shop across Kerala" className="text-xs text-white/55">
          <span className="font-semibold text-white/70">Kids shop in Kerala: </span>
          {PLACES.map((p, i) => (
            <span key={p.slug}>{i ? " · " : ""}<Link href={`/kids-shop/${p.slug}`} className="hover:text-white">{placeLabel(p)}</Link></span>
          ))}
        </nav>
      </Container>
      <div className="border-t border-white/10">
        <Container className="flex flex-col items-center gap-1.5 py-4 text-center text-[0.7rem] text-white/50 sm:gap-3 sm:py-6 sm:text-xs lg:flex-row lg:items-center lg:justify-between lg:text-left">
          <p>© {siteConfig.copyrightYear} {siteConfig.legalName}. <L en="All rights reserved." ml="എല്ലാ അവകാശങ്ങളും നിക്ഷിപ്തം." /></p>
          <p>Cash on delivery · Orders on WhatsApp</p>
          <p className="tracking-[0.18em] text-white/40 uppercase">Powered by <span className="font-semibold text-white/60">MotherBits Technologies LLP</span></p>
        </Container>
      </div>
    </footer>
    </>
  );
}

function FooterColumn({ title, links }: { title: React.ReactNode; links: { title: React.ReactNode; href: string }[] }) {
  return (
    <div>
      <p className="font-heading text-sm font-semibold tracking-wide text-gold">{title}</p>
      <ul className="mt-3 flex flex-col gap-2 text-sm sm:mt-4 sm:gap-2.5">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="text-white/70 transition-colors hover:text-white">{l.title}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
