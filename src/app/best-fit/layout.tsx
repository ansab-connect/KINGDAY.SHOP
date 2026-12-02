import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CalendarCheck, Phone, ShoppingBag } from "lucide-react";
import { BestFitMark, waLink } from "@/components/best-fit-site/site";
import { WhatsAppIcon } from "@/components/store/whatsapp-icon";
import { bestFitBase, bestFitSite } from "@/config/best-fit";
import { getBestFitContact } from "@/features/best-fit/site";

export const metadata: Metadata = {
  title: { default: "BEST FIT – Electric Vehicle & Bicycle Service in Calicut", template: "%s | BEST FIT Service" },
  description: bestFitSite.description,
  keywords: [...bestFitSite.keywords],
  applicationName: "BEST FIT",
  openGraph: { type: "website", siteName: "BEST FIT", locale: "en_IN", url: bestFitBase },
  twitter: { card: "summary_large_image" },
};

async function MobileBar() {
  const c = await getBestFitContact();
  return (
    <nav aria-label="Quick contact" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-3 border-t bg-white/95 backdrop-blur md:hidden">
      <a href={c.phoneHref} className="flex flex-col items-center gap-0.5 py-2 text-xs font-semibold text-[#4B0082]"><Phone aria-hidden className="size-5" /> Call</a>
      {c.whatsapp ? <a href={waLink(c.whatsapp)} target="_blank" rel="noopener noreferrer" className="flex flex-col items-center gap-0.5 py-2 text-xs font-semibold text-[#128C7E]"><WhatsAppIcon className="size-5" /> WhatsApp</a> : <span />}
      <Link href="/book-service" className="flex flex-col items-center gap-0.5 bg-[#4B0082] py-2 text-xs font-semibold text-white"><CalendarCheck aria-hidden className="size-5" /> Book</Link>
    </nav>
  );
}

async function FooterContact() {
  const c = await getBestFitContact();
  return (
    <ul className="flex flex-col gap-1.5 text-sm text-white/80">
      {c.phone ? <li><a href={c.phoneHref} className="hover:text-white">Call: {c.phone}</a></li> : null}
      {c.whatsapp ? <li><a href={waLink(c.whatsapp)} target="_blank" rel="noopener noreferrer" className="hover:text-white">WhatsApp: {c.whatsappDisplay}</a></li> : null}
      {c.email ? <li><a href={`mailto:${c.email}`} className="hover:text-white">{c.email}</a></li> : null}
      {c.hours ? <li>{c.hours}</li> : null}
    </ul>
  );
}

/** BEST FIT has its own header and footer: a service site, kept apart from KING DAY shopping. */
export default function BestFitLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <a href="#bf-main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-2">Skip to content</a>
      <header className="sticky top-0 z-30 border-b bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4">
          <Link href="/best-fit" aria-label="BEST FIT home" className="flex flex-col leading-none">
            <BestFitMark className="text-2xl" />
            <span className="text-[0.62rem] font-semibold tracking-[0.18em] text-muted-foreground uppercase">Service by MOTHERBITS Technologies</span>
          </Link>
          <nav aria-label="BEST FIT" className="ml-auto hidden items-center gap-5 text-sm font-semibold text-deep md:flex">
            <Link href="/best-fit/service-centre" className="hover:text-[#4B0082]">Service Centre</Link>
            <Link href="/best-fit/contact" className="hover:text-[#4B0082]">Contact</Link>
            <Link href="/" className="inline-flex items-center gap-1 text-muted-foreground hover:text-[#4B0082]"><ShoppingBag aria-hidden className="size-4" /> Shop KING DAY</Link>
          </nav>
          <Link href="/book-service" className="ml-auto inline-flex h-10 items-center gap-2 rounded-full bg-[#4B0082] px-4 text-sm font-semibold text-white md:ml-0">
            <CalendarCheck aria-hidden className="size-4" /> Book a Service
          </Link>
        </div>
      </header>
      <main id="bf-main" className="flex-1 pb-16 md:pb-0">{children}</main>
      <footer className="bg-deep text-white">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 pb-24 sm:grid-cols-2 md:pb-10 lg:grid-cols-4">
          <div>
            <p className="font-heading text-2xl font-extrabold"><span className="text-white">BEST</span> <span className="text-gold">FIT</span></p>
            <p className="mt-2 text-sm text-white/70">Service and repair for electric vehicles and bicycles in Calicut, Kerala. Service by MOTHERBITS Technologies.</p>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold text-gold">Quick links</p>
            <ul className="flex flex-col gap-1.5 text-sm text-white/80">
              <li><Link href="/book-service" className="hover:text-white">Book a Service</Link></li>
              <li><Link href="/best-fit/service-centre" className="hover:text-white">Nearby Service Centre</Link></li>
              <li><Link href="/best-fit/contact" className="hover:text-white">Contact Support</Link></li>
            </ul>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold text-gold">Contact</p>
            <Suspense fallback={null}><FooterContact /></Suspense>
            <Link href="/best-fit/service-centre" className="mt-2 inline-block text-sm font-semibold text-gold hover:underline">Service centre &amp; map</Link>
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold text-gold">Buying a ride-on?</p>
            <p className="text-sm text-white/70">New jeeps, bikes, scooters and cycles are sold at KING DAY.</p>
            <Link href="/" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-gold hover:underline"><ShoppingBag aria-hidden className="size-4" /> Shop at KING DAY</Link>
          </div>
        </div>
        <p className="border-t border-white/10 py-4 text-center text-xs text-white/50">© 2026 BEST FIT · Service by MOTHERBITS Technologies</p>
      </footer>
      <Suspense fallback={null}><MobileBar /></Suspense>
    </div>
  );
}
