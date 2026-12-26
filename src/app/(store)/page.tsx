import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, CreditCard, Crown, Lock, MessageCircle, Quote, ShieldCheck, ShoppingCart, Truck, Wrench } from "lucide-react";
import { L } from "@/components/i18n/lang";
import { HeroStage } from "@/components/store/hero/hero-stage";
import { CampaignHero } from "@/components/store/hero/campaign-hero";
import { publicStorageUrl } from "@/lib/storage";
import { getActiveHeroTheme } from "@/features/marketing/hero-themes";
import { getInstagramPosts, INSTAGRAM_URL } from "@/features/marketing/instagram";
import { RoyalMomentsSection } from "@/components/store/instagram-embeds";
import { LittleRoyalsSection } from "@/components/store/little-royals";
import { getLittleRoyals } from "@/features/marketing/little-royals";
import { resolveDecor } from "@/features/marketing/hero-theme-config";
import { NewsletterForm } from "@/components/store/newsletter-form";
import { Stars } from "@/components/store/price";
import { ProductCard, ProductGrid } from "@/components/store/product-card";
import { CategoryIcon, ProductVisual } from "@/components/store/product-visual";
import { SeoLocalBlock } from "@/components/store/seo-local-block";
import { Container, SectionHeading } from "@/components/store/section";
import { siteConfig } from "@/config/site";
import { whyChoose } from "@/config/storefront";
import {
  getBestsellers,
  getCatalogSource,
  getBrands,
  getCategories,
  getFeaturedReviews,
  getNewArrivals,
  getAllProducts,
  getOfferProducts,
} from "@/features/catalog/queries";
import { discountPercent, formatPaise } from "@/lib/format";
import { Thumb } from "@/components/store/thumb";

export const metadata: Metadata = {
  title: { absolute: `${siteConfig.name} | Kids Electric Cars, Cycles & Toys in Calicut, Kerala – Shop Online India` },
  description: "KING DAY, Calicut (Kozhikode): kids electric jeeps & cars, ride-ons, kids electric bikes & cycles, bicycles and toys. Delivery across Kerala and all over India, Bajaj Finserv EMI and service support.",
  alternates: { canonical: "/" },
  openGraph: { title: `${siteConfig.name} | Kids Electric Jeeps, Ride-On Cars & Bicycles`, url: "/", images: [{ url: "/apple-icon.png", alt: "KING DAY" }] },
};

const whyIcons = { shield: ShieldCheck, check: Check, lock: Lock, chat: MessageCircle } as const;

export default async function HomePage() {
  const [categories, bestsellers, newArrivals, allOffers, brands, reviews, source, instagram, heroTheme, littleRoyals] = await Promise.all([
    getCategories(),
    getBestsellers(8),
    getNewArrivals(8),
    getOfferProducts(20),
    getBrands(),
    getFeaturedReviews(3),
    getCatalogSource(),
    getInstagramPosts(),
    getActiveHeroTheme(),
    getLittleRoyals(),
  ]);
  const offers = allOffers.slice(0, 6);
  // Active theme's hero banner (Admin → Season & Theme): a campaign's, or STANDARD's own when set.
  const banner = heroTheme.banner;
  const bannerImage = banner && (banner.desktop_path || banner.mobile_path);
  const campaignPicks = banner?.product_ids.length ? (await getAllProducts()).filter((p) => banner.product_ids.includes(p.id)) : [];
  const ctaHref = banner?.cta_text && banner.cta_href ? banner.cta_href : "/shop";
  const topDiscount = Math.max(...allOffers.map((p) => discountPercent(p.mrp, p.price)), 0);

  return (
    <>
      {/* 1. Hero: the active campaign's own banner, else our seasonal scene with King, Mia and the customer's characters */}
      {bannerImage ? (
        <CampaignHero
          banner={banner}
          desktopUrl={publicStorageUrl("category-images", banner.desktop_path)}
          mobileUrl={publicStorageUrl("category-images", banner.mobile_path)}
          sky={heroTheme.sky}
          accent={heroTheme.accent}
        />
      ) : (
      <section className="bg-deep text-white">
        <HeroStage theme={heroTheme} split topDiscount={topDiscount} className="h-[22rem] w-full sm:h-[28rem] lg:h-[36rem]">
          <div className="absolute inset-0 z-10 bg-gradient-to-b from-deep/80 via-deep/20 to-transparent lg:bg-gradient-to-r lg:from-deep/85 lg:via-deep/45 lg:to-transparent" />
          <Container className="absolute inset-x-0 top-0 z-10 pt-5 text-center sm:pt-8 lg:inset-y-0 lg:flex lg:items-center lg:pt-0 lg:text-left">
            <div className="lg:max-w-[46%]">
              <p className="hidden items-center gap-2 text-base font-semibold text-white/90 lg:flex">
                <Crown aria-hidden className="size-6 text-gold" /> <L en="Kids' Ride-Ons · Bicycles · E-Bikes" ml="കുട്ടികളുടെ റൈഡ്-ഓണുകൾ · സൈക്കിളുകൾ · ഇ-ബൈക്കുകൾ" />
              </p>
              <h1 className="text-[1.7rem] leading-[1.1] font-extrabold drop-shadow-[0_2px_6px_rgb(0_0_0/0.45)] sm:text-5xl lg:mt-4 lg:text-[3.6rem]">
                {banner?.headline ? (
                  <span style={{ color: "white" }}>{banner.headline}</span>
                ) : (
                  <L en={<>Premium Rides <br className="hidden lg:block" />for <span className="text-gold">Every Age.</span></>} ml={<span className="block text-[0.72em] leading-tight">എല്ലാ പ്രായക്കാർക്കും <span className="text-gold">പ്രീമിയം റൈഡുകൾ.</span></span>} />
                )}
              </h1>
              {banner?.subtitle ? <p className="mt-2 text-sm text-white/90 drop-shadow sm:text-lg">{banner.subtitle}</p> : null}
              <ul className="mt-7 hidden flex-wrap gap-2.5 lg:flex">
                {[
                  { icon: ShieldCheck, en: "Genuine Brands", ml: "ഒറിജിനൽ ബ്രാൻഡുകൾ" },
                  { icon: CreditCard, en: "Bajaj EMI", ml: "ബജാജ് EMI" },
                  { icon: Truck, en: "Free Delivery on Online Pay", ml: "ഓൺലൈൻ പേയ്മെന്റിന് ഫ്രീ ഡെലിവറി" },
                  { icon: Wrench, en: "Service & Warranty", ml: "സർവീസ് & വാറന്റി" },
                ].map((f) => (
                  <li key={f.en} className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-sm leading-tight font-medium backdrop-blur-sm">
                    <f.icon aria-hidden className="size-5 text-gold" /> <L en={f.en} ml={f.ml} />
                  </li>
                ))}
              </ul>
              <div className="mt-8 hidden gap-4 lg:flex">
                <Link
                  href={ctaHref}
                  className="group inline-flex h-12 items-center justify-center gap-2 rounded-full bg-gold px-6 text-sm font-bold text-deep shadow-[0_10px_30px_-10px_rgb(212_175_55/0.8)] transition-all hover:bg-gold-300 sm:h-13 sm:px-8 sm:text-base"
                >
                  <ShoppingCart aria-hidden className="size-5" /> {banner?.cta_text ? banner.cta_text : <L en="Shop Now" ml="ഇപ്പോൾ വാങ്ങൂ" />}
                  <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <Link
                  href="/book-service"
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-full border-2 border-white/80 px-6 text-sm font-bold text-white transition-colors hover:bg-white/10 sm:h-13 sm:px-8 sm:text-base"
                >
                  <Wrench aria-hidden className="size-5" /> <L en="Book a Service" ml="സർവീസ് ബുക്ക് ചെയ്യുക" />
                </Link>
              </div>
            </div>
          </Container>
        </HeroStage>
        {/* Phones and tablets: buttons and features under the scene */}
        <Container className="py-4 lg:hidden">
          <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-center sm:gap-3">
            <Link
                  href={ctaHref}
                  className="group inline-flex h-11 items-center justify-center gap-2 rounded-full bg-gold px-4 text-sm font-bold text-deep shadow-[0_10px_30px_-10px_rgb(212_175_55/0.8)] transition-all hover:bg-gold-300 sm:h-13 sm:px-8 sm:text-base"
                >
                  <ShoppingCart aria-hidden className="size-5" /> {banner?.cta_text ? banner.cta_text : <L en="Shop Now" ml="ഇപ്പോൾ വാങ്ങൂ" />}
                  <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
                <Link
                  href="/book-service"
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-full border-2 border-white/80 px-4 text-sm font-bold text-white transition-colors hover:bg-white/10 sm:h-13 sm:px-8 sm:text-base"
                >
                  <Wrench aria-hidden className="size-5" /> <L en="Book a Service" ml="സർവീസ് ബുക്ക് ചെയ്യുക" />
                </Link>
          </div>
          <ul className="mt-3 flex snap-x gap-2 overflow-x-auto [scrollbar-width:none] sm:justify-center [&::-webkit-scrollbar]:hidden">
            {[
                  { icon: ShieldCheck, en: "Genuine Brands", ml: "ഒറിജിനൽ ബ്രാൻഡുകൾ" },
                  { icon: CreditCard, en: "Bajaj EMI", ml: "ബജാജ് EMI" },
                  { icon: Truck, en: "Free Delivery on Online Pay", ml: "ഓൺലൈൻ പേയ്മെന്റിന് ഫ്രീ ഡെലിവറി" },
                  { icon: Wrench, en: "Service & Warranty", ml: "സർവീസ് & വാറന്റി" },
                ].map((f) => (
              <li key={f.en} className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium whitespace-nowrap">
                <f.icon aria-hidden className="size-4 text-gold" /> <L en={f.en} ml={f.ml} />
              </li>
            ))}
          </ul>
        </Container>
      </section>
      )}

      {campaignPicks.length ? (
        <section aria-label="Campaign picks" className="pt-8 sm:pt-10">
          <Container>
            <SectionHeading eyebrow="Campaign picks" title={banner?.headline || "Campaign picks"} href={ctaHref} />
            <div className="mt-6">
              <ProductGrid products={campaignPicks} priorityCount={0} />
            </div>
          </Container>
        </section>
      ) : null}

      {/* 2. Featured categories: cards that overlap the hero */}
      <section className="relative z-10 pb-6 sm:pb-10 lg:-mt-14">
        <Container>
          {/* All categories at a glance, highlighted in their own card: no sideways scrolling. */}
          <div className="mt-5 rounded-3xl border-2 border-gold/60 bg-white p-3 shadow-lift sm:p-5 lg:mt-0">
          <div className="mb-3 flex items-end justify-between gap-3 px-1 sm:mb-4">
            <h2 className="font-heading text-lg font-extrabold text-deep sm:text-2xl">
              <span className="mr-2 inline-block h-6 w-1.5 rounded-full bg-gold align-middle sm:h-7" aria-hidden />
              <L en="Shop by category" ml="വിഭാഗം അനുസരിച്ച്" />
            </h2>
            <Link href="/shop" className="shrink-0 text-xs font-bold text-royal hover:underline sm:text-sm"><L en="View all →" ml="എല്ലാം കാണുക →" /></Link>
          </div>
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-7">
            {categories.map((c, i) => (
              <li key={c.slug}>
                <Link
                  href={`/categories/${c.slug}`}
                  className={`group flex h-full flex-col items-center gap-1.5 rounded-2xl border-2 border-royal-100 px-1.5 py-2.5 text-center shadow-card transition-all duration-300 hover:-translate-y-1 hover:border-gold hover:shadow-lift sm:gap-2 sm:p-3 ${["bg-royal-50", "bg-[#fbeef8]", "bg-[#f1ecfb]", "bg-gold-50"][i % 4]}`}
                >
                  <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-white sm:size-20 lg:size-24">
                    {c.imageUrl ? (
                      <Thumb src={c.imageUrl} px={80} eager={i < 8} className="size-full object-contain p-1 transition-transform duration-500 group-hover:scale-105" />
                    ) : (
                      <CategoryIcon slug={c.slug} strokeWidth={1.4} className="size-7 text-royal sm:size-8" />
                    )}
                  </span>
                  <span className="line-clamp-2 font-heading text-[0.7rem] leading-tight font-extrabold break-words text-royal uppercase sm:text-sm">{c.name}</span>
                  <span className="hidden text-[0.68rem] text-muted-foreground sm:block"><L en={`${c.productCount} items`} ml={`${c.productCount} എണ്ണം`} /></span>
                </Link>
              </li>
            ))}
          </ul>
          </div>
        </Container>
      </section>

      {/* 3. Bestsellers */}
      {bestsellers.length ? (
      <section className="bg-white py-10 sm:py-14">
        <Container>
          <SectionHeading eyebrow={<L en="Most loved" ml="ഏറ്റവും ഇഷ്ടപ്പെട്ടവ" />} title={<L en="Bestsellers" ml="ബെസ്റ്റ് സെല്ലറുകൾ" />} description={<L en="The rides families choose again and again." ml="കുടുംബങ്ങൾ വീണ്ടും വീണ്ടും തിരഞ്ഞെടുക്കുന്നവ." />} href="/shop?sort=rating" />
          <ProductGrid products={bestsellers} />
        </Container>
      </section>
      ) : null}

      {/* 4. New arrivals */}
      {newArrivals.length ? (
      <section className="py-10 sm:py-14">
        <Container>
          <SectionHeading eyebrow={<L en="Just landed" ml="പുതിയതായി എത്തിയവ" />} title={<L en="New arrivals" ml="പുതിയ ഉൽപ്പന്നങ്ങൾ" />} href="/shop?sort=newest" />
        </Container>
        <div className="mx-auto max-w-7xl">
          <ul className="flex snap-x snap-mandatory gap-4 overflow-x-auto scroll-px-4 px-4 pb-4 sm:gap-6 sm:px-6 lg:px-8 [&::-webkit-scrollbar]:hidden [scrollbar-width:none]">
            {newArrivals.map((p) => (
              <li key={p.id} className="w-[46%] shrink-0 snap-start sm:w-[30%] lg:w-[22.5%]">
                <ProductCard product={p} />
              </li>
            ))}
          </ul>
        </div>
      </section>
      ) : null}

      {/* 5. Special offers */}
      {offers.length ? (
      <section className="py-4 sm:py-8">
        <Container>
          <div className="kd-offers grid overflow-hidden rounded-3xl bg-deep lg:grid-cols-[1fr_1.6fr]">
            <div className="relative flex flex-col justify-center p-8 text-white sm:p-12">
              <div aria-hidden className="absolute -top-24 -left-24 size-72 rounded-full bg-royal/60 blur-3xl" />
              <p className="relative text-xs font-semibold tracking-[0.2em] text-gold uppercase"><L en="Special offers" ml="പ്രത്യേക ഓഫറുകൾ" /></p>
              <p className="relative mt-3 font-heading text-4xl font-extrabold sm:text-5xl">
                <L en={<>Up to <span className="text-gold">{topDiscount}%</span> off</>} ml={<><span className="text-gold">{topDiscount}%</span> വരെ ഇളവ്</>} />
              </p>
              <p className="relative mt-3 max-w-xs text-sm text-white/70"><L en="Selected rides and toys at royal prices, for a limited time." ml="തിരഞ്ഞെടുത്ത റൈഡുകളും കളിപ്പാട്ടങ്ങളും പരിമിത കാലത്തേക്ക് മികച്ച വിലയിൽ." /></p>
              <Link href="/offers" className="relative mt-8 inline-flex h-11 w-fit items-center gap-2 rounded-full bg-gold px-6 text-sm font-semibold text-deep hover:bg-gold-300">
                <L en="See all offers" ml="എല്ലാ ഓഫറുകളും" /> <ArrowRight aria-hidden className="size-4" />
              </Link>
            </div>
            <ul className="grid grid-cols-3 gap-2 bg-white p-3 sm:gap-3 sm:p-5 lg:rounded-l-3xl">
              {offers.map((p) => (
                <li key={p.id}><MiniOfferCard product={p} /></li>
              ))}
            </ul>
          </div>
        </Container>
      </section>
      ) : null}

      {/* 6. Featured brands */}
      {brands.length ? (
      <section className="py-10 sm:py-14">
        <Container>
          <SectionHeading eyebrow={<L en="Trusted makers" ml="വിശ്വസ്ത നിർമ്മാതാക്കൾ" />} title={<L en="Featured brands" ml="പ്രധാന ബ്രാൻഡുകൾ" />} align="center" />
          <ul className="flex flex-wrap justify-center gap-2 sm:gap-3">
            {brands.map((b) => (
              <li key={b.slug}>
                <Link
                  href={`/shop?brand=${b.slug}`}
                  className="inline-flex h-11 items-center gap-2 rounded-full border border-border/70 bg-white px-5 text-sm font-semibold text-deep transition-colors hover:border-royal-200 hover:text-royal"
                >
                  {b.name} <span className="text-xs font-normal text-muted-foreground">{b.productCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </section>
      ) : null}

      {/* 7. Why choose KING DAY */}
      <section className="bg-white py-10 sm:py-14">
        <Container>
          <SectionHeading eyebrow={<L en="The KING DAY promise" ml="KING DAY ഉറപ്പ്" />} title={<L en="Why families choose us" ml="കുടുംബങ്ങൾ ഞങ്ങളെ തിരഞ്ഞെടുക്കുന്നതെന്തുകൊണ്ട്" />} align="center" />
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {whyChoose.map((w) => {
              const Icon = whyIcons[w.icon];
              return (
                <li key={w.title} className="flex gap-4 rounded-2xl border border-border/70 bg-white p-5 shadow-card">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-gold-200 bg-white text-royal shadow-sm">
                    <Icon aria-hidden className="size-5" />
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-deep">{w.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{w.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Container>
      </section>

      {/* 7b. Our Little Kings & Queens (Admin → Little Kings & Queens) */}
      <LittleRoyalsSection items={littleRoyals} />

      {/* 8. Customer reviews */}
      {reviews.length ? (
      <section className="py-10 sm:py-14">
        <Container>
          <SectionHeading eyebrow={<L en="Happy little royals" ml="സന്തുഷ്ട കുഞ്ഞുങ്ങൾ" />} title={<L en="What parents say" ml="മാതാപിതാക്കൾ പറയുന്നത്" />} description={source === "preview" ? "Sample reviews shown in preview mode." : undefined} align="center" />
          <ul className="grid gap-4 md:grid-cols-3">
            {reviews.map((r) => (
              <li key={r.id} className="relative flex flex-col rounded-2xl border bg-white p-6">
                <Quote aria-hidden className="absolute top-6 right-6 size-8 text-gold-200" />
                <Stars value={r.rating} />
                <p className="mt-4 font-heading text-lg font-semibold text-deep">{r.title}</p>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-muted-foreground">{r.body}</p>
                <p className="mt-5 text-sm font-medium text-deep">
                  {r.author} <span className="font-normal text-muted-foreground">· {r.city}</span>
                </p>
              </li>
            ))}
          </ul>
        </Container>
      </section>
      ) : null}

      {/* 9. Promotional banners */}
      <section className="pb-10 sm:pb-14">
        <Container className="grid gap-4 md:grid-cols-2">
          <PromoBanner
            href="/categories/electric-jeeps-cars"
            eyebrow="Ride-on jeeps & cars"
            title="Their first set of wheels"
            body="Parental remotes, soft starts and real-feel details."
            categorySlug="electric-jeeps-cars"
            tone="royal"
          />
          <PromoBanner
            href="/categories/tricycles"
            eyebrow="For toddlers"
            title="Tiny trikes, big adventures"
            body="Parent-handle tricycles that grow with your child."
            categorySlug="tricycles"
            tone="gold"
          />
        </Container>
      </section>

      {/* 10. Royal Moments (Admin → Royal Moments; panel follows Season & Theme) */}
      <RoyalMomentsSection posts={instagram} decor={resolveDecor(heroTheme) === "christmas" ? "christmas" : "none"} instagramUrl={INSTAGRAM_URL} />

      {/* 11. Newsletter */}
      <section className="pb-10 sm:pb-14">
        <Container>
          <div className="relative overflow-hidden rounded-3xl bg-royal px-6 py-12 text-center sm:px-12 sm:py-16">
            <div aria-hidden className="absolute -right-20 -bottom-28 size-80 rounded-full border border-gold/30" />
            <div aria-hidden className="absolute -right-8 -bottom-16 size-56 rounded-full border border-gold/20" />
            <p className="relative text-xs font-semibold tracking-[0.2em] text-gold uppercase"><L en="Join the royal club" ml="റോയൽ ക്ലബ്ബിൽ ചേരൂ" /></p>
            <h2 className="relative mt-3 text-3xl font-bold text-white sm:text-4xl"><L en="Offers and new arrivals, first." ml="ഓഫറുകളും പുതിയ ഉൽപ്പന്നങ്ങളും ആദ്യം അറിയൂ." /></h2>
            <p className="relative mx-auto mt-3 max-w-md text-sm text-white/70">
              <L en="One thoughtful email a month. No spam, unsubscribe any time." ml="മാസത്തിൽ ഒരു ഇമെയിൽ മാത്രം. സ്പാം ഇല്ല, എപ്പോൾ വേണമെങ്കിലും നിർത്താം." />
            </p>
            <div className="relative mt-8 flex justify-center">
              <NewsletterForm />
            </div>
          </div>
        </Container>
      </section>
      <Container className="pb-10"><SeoLocalBlock keyword="Kids Electric Cars, Cycles & Toys" /></Container>
    </>
  );
}

function PromoBanner({
  href,
  eyebrow,
  title,
  body,
  categorySlug,
  tone,
}: {
  href: string;
  eyebrow: string;
  title: string;
  body: string;
  categorySlug: string;
  tone: "royal" | "gold";
}) {
  const dark = tone === "royal";
  return (
    <Link
      href={href}
      className={`group relative flex min-h-60 overflow-hidden rounded-3xl p-8 transition-shadow duration-500 hover:shadow-lift sm:p-10 ${
        dark ? "bg-deep text-white" : "bg-gold-100 text-deep"
      }`}
    >
      <div className="relative z-10 max-w-[60%]">
        <p className={`text-xs font-semibold tracking-[0.2em] uppercase ${dark ? "text-gold" : "text-gold-700"}`}>{eyebrow}</p>
        <p className="mt-3 font-heading text-2xl font-bold sm:text-3xl">{title}</p>
        <p className={`mt-2 text-sm ${dark ? "text-white/70" : "text-deep/70"}`}>{body}</p>
        <span className={`mt-6 inline-flex items-center gap-1.5 text-sm font-semibold ${dark ? "text-gold" : "text-royal"}`}>
          <L en="Shop now" ml="ഇപ്പോൾ വാങ്ങൂ" /> <ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
      <CategoryIcon
        slug={categorySlug}
        strokeWidth={1}
        className={`absolute -right-6 -bottom-8 size-56 transition-transform duration-700 ease-royal group-hover:-translate-x-2 group-hover:scale-105 ${
          dark ? "text-royal-400/50" : "text-gold-400/60"
        }`}
      />
    </Link>
  );
}

/** Small offer tile for the home "Special offers" grid: photo, % off, price. */
function MiniOfferCard({ product }: { product: Awaited<ReturnType<typeof getOfferProducts>>[number] }) {
  const off = discountPercent(product.mrp, product.price);
  return (
    <Link href={`/products/${product.slug}`} className="group block overflow-hidden rounded-xl border border-border/70 bg-white transition-shadow hover:shadow-lift">
      <div className="relative">
        <ProductVisual image={product.images[0]} categorySlug={product.category.slug} sizes="(min-width: 1024px) 14vw, 33vw" className="aspect-square bg-gradient-to-b from-canvas to-white" />
        {off >= 5 ? <span className="absolute top-1.5 left-1.5 rounded-md bg-gold px-1.5 py-0.5 text-[0.6rem] font-bold text-deep shadow-sm">-{off}%</span> : null}
      </div>
      <div className="p-1.5 sm:p-2">
        <p className="line-clamp-1 text-[0.7rem] font-semibold text-deep sm:text-xs">{product.name}</p>
        <p className="text-xs font-bold text-royal tabular sm:text-sm">{formatPaise(product.price)}</p>
      </div>
    </Link>
  );
}
