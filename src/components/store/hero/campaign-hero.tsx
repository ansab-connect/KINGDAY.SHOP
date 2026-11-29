import Link from "next/link";
import { getImageProps } from "next/image";
import { ArrowRight } from "lucide-react";
import type { HeroBanner } from "@/features/marketing/hero-theme-config";
import { cn } from "@/lib/utils";

type Props = {
  banner: HeroBanner;
  desktopUrl: string | null;
  mobileUrl: string | null;
  sky: [string, string];
  accent: string;
  /** Admin preview: force one layout instead of switching at the md breakpoint. */
  preview?: "desktop" | "mobile";
  className?: string;
};

/**
 * A seasonal campaign's own hero banner (uploaded desktop + mobile images, headline, CTA).
 * The box keeps a fixed aspect ratio (4:5 phones, 21:8 desktop) so nothing jumps while the
 * image loads; the campaign colours show underneath until it does.
 */
export function CampaignHero({ banner, desktopUrl, mobileUrl, sky, accent, preview, className }: Props) {
  const desk = desktopUrl ?? mobileUrl;
  const mob = mobileUrl ?? desktopUrl;
  const href = banner.cta_href || "/offers";
  const external = href.startsWith("https://");
  const mobileOnly = preview === "mobile";
  const desktopOnly = preview === "desktop";
  const ratio = mobileOnly ? "aspect-[4/5]" : desktopOnly ? "aspect-[21/8]" : "aspect-[4/5] md:aspect-[21/8]";

  let picture: React.ReactNode = null;
  if (desk && mob) {
    const common = { alt: banner.headline || "KING DAY campaign", fill: true, priority: !preview, sizes: "100vw", quality: 75 } as const;
    const { props: d } = getImageProps({ ...common, src: desk });
    const { props: m } = getImageProps({ ...common, src: mob });
    const { srcSet: _d, ...dImg } = d;
    void _d;
    picture = mobileOnly ? (
      // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
      <img {...m} className="object-cover" />
    ) : desktopOnly ? (
      // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
      <img {...d} className="object-cover" />
    ) : (
      <picture>
        <source media="(min-width: 768px)" srcSet={d.srcSet} sizes="100vw" />
        <source media="(max-width: 767px)" srcSet={m.srcSet} sizes="100vw" />
        {/* eslint-disable-next-line jsx-a11y/alt-text */}
        <img {...dImg} src={m.src} className="object-cover" />
      </picture>
    );
  }

  const cta = banner.cta_text ? (
    external ? (
      <a href={href} target="_blank" rel="noopener noreferrer" className={btn} style={{ background: accent }}>
        {banner.cta_text} <ArrowRight aria-hidden className="size-4" />
      </a>
    ) : (
      <Link href={href} className={btn} style={{ background: accent }}>
        {banner.cta_text} <ArrowRight aria-hidden className="size-4" />
      </Link>
    )
  ) : null;

  return (
    <section aria-label={banner.headline || "Campaign"} className={cn("relative w-full overflow-hidden text-white", ratio, className)} style={{ background: `linear-gradient(135deg, ${sky[0]}, ${sky[1]})` }}>
      {picture}
      {/* Readable text on any photo: dark fade at the bottom on phones, on the left on desktop. */}
      <div className={cn("absolute inset-0 bg-gradient-to-t from-deep/85 via-deep/25 to-transparent", !mobileOnly && "md:bg-gradient-to-r md:from-deep/80 md:via-deep/30")} />
      <div className={cn("absolute inset-x-0 bottom-0 flex flex-col items-center gap-3 p-6 text-center", !mobileOnly && "md:inset-y-0 md:left-0 md:max-w-[50%] md:items-start md:justify-center md:p-12 md:text-left")}>
        <span className="rounded-full bg-white/15 px-3 py-1 text-[0.65rem] font-bold tracking-[0.2em] backdrop-blur-sm">KING DAY</span>
        {banner.headline ? (
          <h1 className={cn("text-3xl leading-[1.05] font-extrabold drop-shadow-[0_2px_8px_rgb(0_0_0/0.5)]", !mobileOnly && "md:text-5xl lg:text-6xl")} style={{ color: "white" }}>
            {banner.headline}
          </h1>
        ) : null}
        {banner.subtitle ? <p className={cn("max-w-md text-sm text-white/90", !mobileOnly && "md:text-lg")}>{banner.subtitle}</p> : null}
        {cta}
      </div>
    </section>
  );
}

const btn = "mt-1 inline-flex h-12 items-center gap-2 rounded-full px-7 text-sm font-bold text-deep shadow-lg transition-transform hover:scale-[1.03] sm:text-base";
