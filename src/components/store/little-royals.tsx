import { Crown } from "lucide-react";
import { Container, SectionHeading } from "@/components/store/section";
import { publicStorageUrl } from "@/lib/storage";

type Item = { image_path: string; name: string; caption: string };

/**
 * "Our Little Kings & Queens": kids with their KING DAY rides, in royal gold frames,
 * scrolling on their own (pauses on touch / hover; still for reduced-motion users).
 */
export function LittleRoyalsSection({ items }: { items: Item[] }) {
  const list = items.map((it) => ({ ...it, src: publicStorageUrl("category-images", it.image_path) })).filter((x) => x.src);
  if (!list.length) return null;
  // Enough copies to fill wide screens, then doubled for a seamless loop.
  const base = Array.from({ length: Math.max(1, Math.ceil(8 / list.length)) }, () => list).flat();
  const track = [...base, ...base];
  const card = (it: (typeof list)[number], i: number) => (
    <li key={`${it.image_path}-${i}`} aria-hidden={i >= base.length || undefined} className="w-40 shrink-0 sm:w-52">
      <figure className="relative rounded-[1.4rem] bg-gradient-to-br from-gold via-gold-200 to-gold p-1 shadow-lift">
        <span className="absolute -top-3 left-1/2 z-10 grid size-7 -translate-x-1/2 place-items-center rounded-full bg-royal text-gold shadow-md ring-2 ring-gold">
          <Crown aria-hidden className="size-4" />
        </span>
        {/* eslint-disable-next-line @next/next/no-img-element -- small square photos from storage, lazy loaded */}
        <img src={it.src!} alt={it.name ? `${it.name} with a KING DAY ride` : "A happy KING DAY kid"} loading="lazy" decoding="async" className="aspect-square w-full rounded-[1.15rem] bg-white object-cover" />
        {it.name || it.caption ? (
          <figcaption className="absolute inset-x-1 bottom-1 rounded-b-[1.15rem] bg-gradient-to-t from-deep/85 to-transparent px-2 pt-6 pb-2 text-center text-white">
            {it.name ? <span className="block font-heading text-sm leading-tight font-bold">{it.name}</span> : null}
            {it.caption ? <span className="block text-[0.68rem] text-white/85">{it.caption}</span> : null}
          </figcaption>
        ) : null}
      </figure>
    </li>
  );
  return (
    <section className="overflow-hidden bg-gradient-to-b from-royal-50 to-white py-10 sm:py-14">
      <Container>
        <SectionHeading eyebrow="KING DAY family" title="Our Little Kings & Queens" description="Real kids, real smiles, on their KING DAY rides." align="center" />
      </Container>
      <div className="kd-marquee mt-2 overflow-x-auto pt-4 pb-3 [scrollbar-width:none] motion-safe:overflow-hidden" aria-label="Photos of KING DAY kids">
        <ul className="kd-marquee-track flex w-max gap-4 px-4 sm:gap-6" style={{ animationDuration: `${Math.max(20, list.length * 5)}s` }}>
          {track.map(card)}
        </ul>
      </div>
    </section>
  );
}
