"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { Camera, ChevronDown, ExternalLink, Play, X } from "lucide-react";
import { AutoplayReel } from "@/components/store/autoplay-reel";
import { cn } from "@/lib/utils";

export type Moment = {
  id: string;
  kind: "photo" | "video" | "instagram";
  caption: string;
  href: string | null;
  image: string | null;
  clip: string | null;
  embed: string | null;
};

const STEP = 8;
// A gentle, playful tilt on bigger screens; tiles straighten on hover.
const TILT = ["md:-rotate-1", "md:rotate-[0.8deg]", "md:-rotate-[0.6deg]", "md:rotate-1"];

/** Tile size in the dense grid: a big one opens each batch, clips stand tall, photos mix small and wide. */
function sizeOf(m: Moment, i: number): string {
  if (i % STEP === 0) return "col-span-2 row-span-2";
  if (m.kind !== "photo") return "row-span-2";
  return ["", "col-span-2", "", "row-span-2"][i % 4];
}

export function RoyalMomentsGrid({ items, tone }: { items: Moment[]; tone: "royal" | "christmas" }) {
  const [shown, setShown] = useState(STEP);
  const [open, setOpen] = useState<Moment | null>(null);
  const xmas = tone === "christmas";
  const left = items.length - shown;

  return (
    <>
      <ul className="grid grid-flow-dense auto-rows-[8.5rem] grid-cols-2 gap-3 sm:auto-rows-[10rem] sm:grid-cols-3 sm:gap-4 lg:auto-rows-[11rem] lg:grid-cols-4">
        {items.slice(0, shown).map((m, i) => (
          <li key={m.id} className={cn(sizeOf(m, i), "min-h-0")}>
            <button
              type="button"
              onClick={() => setOpen(m)}
              className={cn(
                "group relative block size-full overflow-hidden rounded-2xl bg-deep text-left shadow-card ring-2 transition duration-300 hover:z-10 hover:scale-[1.02] hover:rotate-0 focus-visible:outline-none focus-visible:ring-4",
                TILT[i % TILT.length],
                xmas ? "ring-gold/80" : "ring-gold/30 hover:ring-gold/70",
              )}
            >
              <Tile m={m} big={i % STEP === 0} xmas={xmas} />
              {m.kind !== "photo" ? (
                <span className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-black/45 text-white backdrop-blur-sm">
                  {m.kind === "instagram" ? <Camera aria-hidden className="size-4" /> : <Play aria-hidden className="size-4 fill-current" />}
                </span>
              ) : null}
              {m.caption ? (
                <>
                  <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
                  <span className="absolute inset-x-3 bottom-2.5 line-clamp-2 text-xs font-medium text-white sm:text-sm">{m.caption}</span>
                </>
              ) : null}
              <span className="sr-only">{m.caption || (m.kind === "photo" ? "Open photo" : m.kind === "instagram" ? "Open Instagram post" : "Play video")}</span>
            </button>
          </li>
        ))}
      </ul>
      {left > 0 ? (
        <div className="mt-6 flex justify-center">
          <button
            type="button"
            onClick={() => setShown((s) => s + STEP)}
            className={cn(
              "inline-flex h-11 items-center gap-1.5 rounded-full px-6 text-sm font-semibold transition",
              xmas ? "bg-gold text-[#8f0a1f] hover:bg-gold/90" : "border-2 border-gold/60 bg-white text-royal hover:bg-gold/10",
            )}
          >
            View more <span className="opacity-70">({left})</span> <ChevronDown aria-hidden className="size-4" />
          </button>
        </div>
      ) : null}
      {open ? <Lightbox m={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function Tile({ m, big, xmas }: { m: Moment; big: boolean; xmas: boolean }) {
  const alt = m.caption || "KING DAY moment";
  if (m.clip) return <AutoplayReel src={m.clip} poster={m.image} label={alt} />;
  if (m.image)
    return (
      <Image
        src={m.image}
        alt={alt}
        fill
        sizes={big ? "(min-width:1024px) 50vw, 100vw" : "(min-width:1024px) 25vw, 50vw"}
        className="object-cover transition-transform duration-500 group-hover:scale-[1.04]"
      />
    );
  // An Instagram link with no cover: a branded tile; the real post loads only when tapped.
  return (
    <span className={cn("absolute inset-0 grid place-items-center text-center", xmas ? "bg-[#9e0b24]" : "bg-royal")}>
      <span className="flex flex-col items-center gap-2 px-3 text-white">
        <span className="grid size-12 place-items-center rounded-full bg-gold text-deep shadow-md"><Camera aria-hidden className="size-6" /></span>
        <span className="text-xs font-semibold tracking-wide">Watch on Instagram</span>
      </span>
    </span>
  );
}

/** Larger view: the photo, the clip with sound controls, or Instagram's own player (loaded only now). */
function Lightbox({ m, onClose }: { m: Moment; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={m.caption || "KING DAY moment"} className="fixed inset-0 z-[80] flex flex-col items-center justify-center gap-3 bg-black/85 p-4" onClick={onClose}>
      <button type="button" onClick={onClose} aria-label="Close" className="absolute top-3 right-3 grid size-10 place-items-center rounded-full bg-white/15 text-white hover:bg-white/25">
        <X className="size-5" />
      </button>
      <div onClick={(e) => e.stopPropagation()} className="flex max-h-[85vh] max-w-full flex-col items-center">
        {m.kind === "instagram" && m.embed ? (
          <iframe
            src={m.embed}
            title={m.caption || "KING DAY on Instagram"}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            className="h-[80vh] w-[min(92vw,26rem)] rounded-2xl border-0 bg-white"
          />
        ) : m.clip ? (
          <video src={m.clip} poster={m.image ?? undefined} controls autoPlay playsInline className="max-h-[80vh] max-w-[92vw] rounded-2xl bg-black" />
        ) : m.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- full-size view of an already-optimised upload
          <img src={m.image} alt={m.caption || "KING DAY moment"} className="max-h-[80vh] max-w-[92vw] rounded-2xl object-contain" />
        ) : null}
        {m.caption ? <p className="mt-3 max-w-md text-center text-sm text-white/85">{m.caption}</p> : null}
      </div>
      {m.href && m.kind !== "instagram" ? (
        <a href={m.href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-deep">
          Open on Instagram <ExternalLink aria-hidden className="size-4" />
        </a>
      ) : null}
    </div>
  );
}
