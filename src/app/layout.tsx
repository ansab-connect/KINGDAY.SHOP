import type { Metadata, Viewport } from "next";
import { DM_Sans, Noto_Sans_Malayalam, Outfit } from "next/font/google";
import { LANG_BOOT_SCRIPT } from "@/components/i18n/lang";
import { PwaManager } from "@/components/pwa/pwa-manager";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CompanyProvider } from "@/components/company-provider";
import { getCompany } from "@/features/company";
import { siteConfig } from "@/config/site";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  display: "swap",
});

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  display: "swap",
});

const malayalam = Noto_Sans_Malayalam({
  variable: "--font-malayalam",
  subsets: ["malayalam"],
  weight: ["400", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: `${siteConfig.name} | Kids Electric Jeeps, Ride-On Cars & Bicycles in Kerala`,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  applicationName: siteConfig.name,
  keywords: ["KING DAY", "Kids Electric Jeep", "Ride-On Cars", "Kids Electric Bike", "Kids Bicycle", "Kids Toys Online Kerala", "Kids toy shop Kozhikode"],
  authors: [{ name: siteConfig.name, url: siteConfig.url }],
  publisher: siteConfig.name,
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } },
  // Google Search Console: set NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION in Vercel (HTML-tag method).
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } } : {}),
  appleWebApp: { capable: true, title: "KING DAY", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    siteName: siteConfig.name,
    locale: siteConfig.locale,
    url: siteConfig.url,
  },
};

export const viewport: Viewport = {
  themeColor: "#4B0082",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const company = await getCompany();
  return (
    <html lang="en-IN" suppressHydrationWarning className={`${outfit.variable} ${dmSans.variable} ${malayalam.variable} h-full antialiased`}>
      <head>
        {/* Applies the saved language before first paint (no flash). Static string, no user input. */}
        <script dangerouslySetInnerHTML={{ __html: LANG_BOOT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">
        <CompanyProvider company={company}>
          <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
        </CompanyProvider>
        <PwaManager />
      </body>
    </html>
  );
}
