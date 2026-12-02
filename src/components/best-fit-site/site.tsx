import Link from "next/link";
import { CalendarCheck, Clock3, Headset, MapPin, Navigation, Phone, ShieldCheck } from "lucide-react";
import { WhatsAppIcon } from "@/components/store/whatsapp-icon";
import { directionsUrl, mapEmbedUrl, type BestFitContact, type Centre } from "@/features/best-fit/site";
import { cn } from "@/lib/utils";

export const waLink = (wa: string, text = "Hi BEST FIT, I would like to book a service.") => `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;

/** BEST FIT wordmark (text, so it is crisp and accessible). */
export function BestFitMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-baseline gap-1.5 font-heading font-extrabold tracking-wide", className)}>
      <span className="text-[#4B0082]">BEST</span>
      <span className="text-gold-700">FIT</span>
    </span>
  );
}

/** Call / WhatsApp / Book buttons (used in hero, pages and the mobile bar). */
export function ContactButtons({ contact, className, size = "lg" }: { contact: BestFitContact; className?: string; size?: "lg" | "sm" }) {
  const h = size === "lg" ? "h-12 px-5 text-base" : "h-10 px-4 text-sm";
  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      <Link href="/book-service" className={cn("inline-flex items-center gap-2 rounded-full bg-[#4B0082] font-semibold text-white shadow-card hover:bg-royal-800", h)}>
        <CalendarCheck aria-hidden className="size-5" /> Book a Service
      </Link>
      {contact.phone ? (
        <a href={contact.phoneHref} className={cn("inline-flex items-center gap-2 rounded-full border-2 border-[#4B0082] bg-white font-semibold text-[#4B0082] hover:bg-royal-50", h)}>
          <Phone aria-hidden className="size-5" /> Call Now
        </a>
      ) : null}
      {contact.whatsapp ? (
        <a href={waLink(contact.whatsapp)} target="_blank" rel="noopener noreferrer" className={cn("inline-flex items-center gap-2 rounded-full bg-[#25D366] font-semibold text-white hover:brightness-95", h)}>
          <WhatsAppIcon className="size-5" /> WhatsApp Now
        </a>
      ) : null}
    </div>
  );
}

/** One service centre: address, hours, Call / WhatsApp / Directions and an embedded Google map. */
export function CentreCard({ centre, contact, map = true, headingLevel = 3 }: { centre: Centre; contact: BestFitContact; map?: boolean; headingLevel?: 2 | 3 }) {
  const H = headingLevel === 2 ? "h2" : "h3";
  const phone = centre.phone?.trim() || contact.phone;
  const wa = (centre.whatsapp ?? "").replace(/\D/g, "") || contact.whatsapp;
  return (
    <article className="overflow-hidden rounded-3xl border bg-white shadow-card">
      <div className="grid gap-0 lg:grid-cols-2">
        <div className="flex flex-col gap-4 p-6 sm:p-8">
          <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-gold-50 px-3 py-1 text-xs font-semibold text-gold-700"><ShieldCheck aria-hidden className="size-4" /> Official BEST FIT Service Centre</p>
          <H className="font-heading text-2xl font-bold text-deep">{centre.name}</H>
          <p className="flex gap-2 text-sm leading-relaxed text-muted-foreground"><MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-[#4B0082]" /><span className="whitespace-pre-line">{centre.address}</span></p>
          {centre.working_hours || contact.hours ? <p className="flex gap-2 text-sm text-muted-foreground"><Clock3 aria-hidden className="mt-0.5 size-4 shrink-0 text-[#4B0082]" />{centre.working_hours || contact.hours}</p> : null}
          <div className="flex flex-wrap gap-2 pt-1">
            {phone ? <a href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#4B0082] px-4 text-sm font-semibold text-white"><Phone aria-hidden className="size-4" /> Call Now</a> : null}
            {wa ? <a href={waLink(wa)} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full bg-[#25D366] px-4 text-sm font-semibold text-white"><WhatsAppIcon className="size-4" /> WhatsApp Now</a> : null}
            <a href={directionsUrl(centre)} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full border-2 border-[#4B0082] px-4 text-sm font-semibold text-[#4B0082]"><Navigation aria-hidden className="size-4" /> Get Directions</a>
          </div>
        </div>
        {map ? (
          <iframe
            title={`Map: ${centre.name}`}
            src={mapEmbedUrl(centre)}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="h-72 w-full border-0 lg:h-full lg:min-h-80"
          />
        ) : null}
      </div>
    </article>
  );
}

export function SupportStrip({ contact }: { contact: BestFitContact }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[
        { icon: CalendarCheck, title: "Book a Service", text: "Pick home service or the service centre.", href: "/book-service" },
        { icon: Phone, title: "Call Now", text: contact.phone || "Call the service team.", href: contact.phone ? contact.phoneHref : "/best-fit/contact" },
        { icon: MapPin, title: "Find Nearby Service Centre", text: "Address, map and directions.", href: "/best-fit/service-centre" },
        { icon: Headset, title: "Contact Support", text: "WhatsApp, call or email the BEST FIT team.", href: "/best-fit/contact" },
      ].map((c) => (
        <Link key={c.title} href={c.href} className="flex items-start gap-3 rounded-2xl border bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-royal-50 text-[#4B0082]"><c.icon aria-hidden className="size-5" /></span>
          <span><span className="block font-semibold text-deep">{c.title}</span><span className="block text-sm text-muted-foreground">{c.text}</span></span>
        </Link>
      ))}
    </div>
  );
}

/** schema.org JSON-LD script. */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
