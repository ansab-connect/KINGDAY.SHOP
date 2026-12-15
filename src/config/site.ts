function canonicalSiteUrl(env: string | undefined): string {
  const raw = (env || "https://www.kingday.in").trim().replace(/\/+$/, "");
  return raw.replace(/^https?:\/\/kingday\.in$/i, "https://www.kingday.in");
}

export const siteConfig = {
  name: "KING DAY",
  legalName: "KING DAY",
  /** Operating company (payslips, invoices, footer credit). */
  company: "MOTHERBITS TECHNOLOGIES LLP",
  tagline: "Every child deserves a royal ride.",
  description:
    "Premium kids' electric jeeps, cars, bikes, scooters, tricycles, bicycles, toys and baby accessories. Every child deserves a royal ride.",
  /** The one public address Google should index. The bare domain redirects to www, so never use it here
   *  (it made every canonical/sitemap URL point at a redirect and kept pages out of Google). */
  url: canonicalSiteUrl(process.env.NEXT_PUBLIC_SITE_URL),
  locale: "en_IN",
  currency: "INR",
  whatsappNumber: process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "",
  /** Static year (Cache Components disallows reading the clock during prerender). */
  copyrightYear: 2026,
} as const;

/** Official brand colours — mirror of the CSS tokens in globals.css. */
export const brandColors = {
  royalPurple: "#4B0082",
  matteGold: "#D4AF37",
  deepPurple: "#1A0F2E",
  white: "#FFFFFF",
} as const;

export const productCategories = [
  { slug: "electric-jeeps-cars", name: "Electric Jeeps & Cars" },
  { slug: "bikes", name: "Bikes" },
  { slug: "scooters", name: "Scooters" },
  { slug: "tricycles", name: "Tricycles" },
  { slug: "cycles", name: "Cycles" },
  { slug: "toys", name: "Toys" },
  { slug: "baby-accessories", name: "Baby Accessories" },
] as const;
