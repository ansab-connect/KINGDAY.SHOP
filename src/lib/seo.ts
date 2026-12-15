import { siteConfig } from "@/config/site";
import { instagramUrl, type Company } from "@/features/company-shared";

/** Names people type for the brand; helps "KING DAY" / "kingday" searches land on the homepage. */
const BRAND_ALIASES = ["KINGDAY", "King Day", "KING DAY Kozhikode", "KING DAY Calicut", "KING DAY Kerala", "KING DAY India", "kingday.in"];

/** The store's Google Maps / Business Profile place (KING DAY, Toy store, Chalapuram). */
export const GOOGLE_MAPS_URL = "https://maps.google.com/?cid=11976249996218551846";

/** All 14 Kerala districts (we deliver to each), with the old/English names people still search. */
export const KERALA_PLACES = ["Kozhikode (Calicut)", "Malappuram", "Kannur", "Kasaragod", "Wayanad", "Palakkad", "Thrissur", "Ernakulam (Kochi)", "Idukki", "Kottayam", "Alappuzha", "Pathanamthitta", "Kollam", "Thiruvananthapuram (Trivandrum)"];

/** JSON-LD helpers (schema.org). Only real store data: no ratings or reviews unless they exist. */
export const ldScript = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });

const abs = (path: string) => (path.startsWith("http") ? path : `${siteConfig.url}${path}`);

/** Organization + WebSite (with site search) + the Kozhikode store (LocalBusiness). */
export function siteJsonLd(company: Company) {
  const sameAs = [GOOGLE_MAPS_URL, company.instagram ? instagramUrl(company.instagram) : "", company.facebook, company.youtube, company.linkedin, company.x].filter((u) => /^https?:\/\//.test(u));
  const orgId = `${siteConfig.url}/#organization`;
  const pin = company.address.match(/\b\d{6}\b/)?.[0];
  const phone = company.phone || company.whatsappDisplay;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: siteConfig.name,
        alternateName: BRAND_ALIASES,
        ...(company.name && company.name !== siteConfig.name ? { legalName: company.name } : {}),
        url: siteConfig.url,
        logo: abs("/apple-icon.png"),
        description: siteConfig.description,
        ...(company.email ? { email: company.email } : {}),
        ...(phone ? { telephone: phone } : {}),
        ...(sameAs.length ? { sameAs } : {}),
      },
      {
        "@type": "WebSite",
        "@id": `${siteConfig.url}/#website`,
        name: siteConfig.name,
        alternateName: BRAND_ALIASES,
        url: siteConfig.url,
        inLanguage: "en-IN",
        publisher: { "@id": orgId },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${siteConfig.url}/shop?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": ["Store", "ToyStore"],
        "@id": `${siteConfig.url}/#store`,
        name: `${siteConfig.name} – Kids' Electric Cars, Cycles & Toys, Kozhikode (Calicut)`,
        alternateName: ["KING DAY Calicut", "KING DAY Kozhikode", "KING DAY Kids Store"],
        description: "Kids electric jeeps, ride-on cars, kids electric bikes and cycles, bicycles, scooters, tricycles and toys in Kozhikode (Calicut), Kerala. Delivery across Kerala and all over India.",
        url: siteConfig.url,
        image: abs("/apple-icon.png"),
        parentOrganization: { "@id": orgId },
        ...(phone ? { telephone: phone } : {}),
        hasMap: company.maps_url || GOOGLE_MAPS_URL,
        geo: { "@type": "GeoCoordinates", latitude: 11.2462712, longitude: 75.7940913 },
        ...(company.email ? { email: company.email } : {}),
        priceRange: "₹₹",
        currenciesAccepted: "INR",
        address: {
          "@type": "PostalAddress",
          streetAddress: company.address,
          addressLocality: "Kozhikode",
          addressRegion: "Kerala",
          ...(pin ? { postalCode: pin } : {}),
          addressCountry: "IN",
        },
        areaServed: [
          { "@type": "City", name: "Kozhikode" },
          { "@type": "City", name: "Calicut" },
          ...KERALA_PLACES.slice(1).map((name) => ({ "@type": "AdministrativeArea", name: name.replace(/ \(.*\)/, "") })),
          { "@type": "State", name: "Kerala" },
          { "@type": "Country", name: "India" },
        ],
        knowsAbout: ["Kids electric cars", "Kids electric jeeps", "Ride-on cars", "Kids electric bikes", "Kids cycles", "Kids bicycles", "Kids toys", "Baby accessories"],
      },
    ],
  };
}

export function breadcrumbJsonLd(items: { name: string; href?: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      ...(it.href ? { item: abs(it.href) } : {}),
    })),
  };
}

/** Search phrase for a category (used in titles/descriptions when the admin left SEO blank). */
export function categoryKeyword(slug: string, name: string): string {
  const s = `${slug} ${name}`.toLowerCase();
  if (/jeep|car|ride/.test(s)) return "Kids Electric Jeeps & Ride-On Cars";
  if (/electric/.test(s) && /cycle/.test(s)) return "Electric Cycles";
  if (/bicycle|cycle/.test(s) && !/tri/.test(s)) return "Kids Bicycles & Cycles";
  if (/bike/.test(s)) return "Kids Electric Bikes";
  if (/scooter/.test(s)) return "Kids Scooters";
  if (/tricycle|tri/.test(s)) return "Kids Tricycles";
  if (/toy/.test(s)) return "Kids Toys";
  if (/baby/.test(s)) return "Baby Accessories";
  return name;
}

/** Electric cycle (e-bike) category or one of its size categories. */
export const isElectricCycle = (slug: string) => /^electric-(cycles|bicycles)/.test(slug);

export const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…`);
