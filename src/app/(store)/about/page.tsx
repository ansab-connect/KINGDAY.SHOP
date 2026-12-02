import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Crown, Eye, Globe, Target, Trophy } from "lucide-react";
import { PageHero } from "@/components/store/page-hero";
import { Container } from "@/components/store/section";
import { getAbout } from "@/features/marketing/about";
import { GALLERY_KEYS, GALLERY_LABELS, type AboutPerson } from "@/features/marketing/about-config";
import { publicStorageUrl } from "@/lib/storage";

export const metadata: Metadata = {
  title: "About Us",
  description: "About KING DAY, Kozhikode: our story, vision, mission, the people behind the store and our achievements.",
  alternates: { canonical: "/about" },
};

const img = (p: string) => publicStorageUrl("category-images", p) ?? "";
const paragraphs = (t: string) => t.split(/\n\s*\n/).map((x) => x.trim()).filter(Boolean);

const SOCIAL_LABELS: Record<keyof AboutPerson["socials"], string> = { instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn", x: "X", youtube: "YouTube", website: "Website" };

function PersonCard({ p }: { p: AboutPerson }) {
  const links = (Object.keys(SOCIAL_LABELS) as (keyof AboutPerson["socials"])[]).filter((k) => p.socials[k]);
  return (
    <li className="flex flex-col items-center rounded-2xl border bg-white p-5 text-center sm:p-6">
      <div className="relative size-28 overflow-hidden rounded-full bg-royal-50 sm:size-32">
        {p.photo ? (
          <Image src={img(p.photo)} alt={p.name} fill sizes="128px" className="object-cover" />
        ) : (
          <span className="grid size-full place-items-center font-heading text-3xl font-bold text-royal">{p.name.charAt(0)}</span>
        )}
      </div>
      <h3 className="mt-4 font-heading text-lg font-bold text-deep">{p.name}</h3>
      {p.designation ? <p className="text-sm font-semibold text-gold-600">{p.designation}</p> : null}
      {p.bio ? <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{p.bio}</p> : null}
      {links.length ? (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {links.map((k) => (
            <a key={k} href={p.socials[k]} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold text-royal hover:bg-royal-50">
              <Globe aria-hidden className="size-3.5" /> {SOCIAL_LABELS[k]}
            </a>
          ))}
        </div>
      ) : null}
    </li>
  );
}

export default async function AboutPage() {
  const a = await getAbout();
  const sections = a.sections.map((s) => ({ ...s, people: s.people.filter((p) => p.active) })).filter((s) => s.active && s.people.length);
  const galleries = GALLERY_KEYS.filter((k) => a.galleries[k].length);

  return (
    <>
      <PageHero title="About KING DAY" description="Every child deserves a royal ride." crumbs={[{ name: "Home", href: "/" }, { name: "About Us" }]} />
      <Container className="py-12 sm:py-16">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_1fr] lg:items-center">
          <div className="max-w-2xl text-base leading-relaxed text-muted-foreground">
            <p className="text-xs font-semibold tracking-[0.2em] text-gold-600 uppercase">Our story</p>
            {a.headline ? <h2 className="mt-3 text-3xl font-bold text-deep">{a.headline}</h2> : null}
            {paragraphs(a.intro).map((t) => <p key={t} className="mt-5">{t}</p>)}
            {paragraphs(a.story).map((t) => <p key={t} className="mt-4">{t}</p>)}
            <Link href="/shop" className="mt-8 inline-flex h-11 items-center rounded-full bg-royal px-6 text-sm font-semibold text-white hover:bg-royal-800">
              Explore the collection
            </Link>
          </div>
          <div className="relative grid aspect-square max-h-96 place-items-center overflow-hidden rounded-3xl bg-deep">
            {a.galleries.company[0] ? (
              <Image src={img(a.galleries.company[0].path)} alt={a.galleries.company[0].caption || "KING DAY"} fill sizes="(min-width: 1024px) 40vw, 100vw" className="object-cover" priority />
            ) : (
              <>
                <div aria-hidden className="absolute size-3/4 rounded-full border border-gold/30" />
                <div aria-hidden className="absolute size-1/2 rounded-full border border-gold/20" />
                <Crown aria-hidden strokeWidth={1.2} className="relative size-24 text-gold" />
              </>
            )}
          </div>
        </div>

        {a.vision || a.mission ? (
          <div className="mt-16 grid gap-4 md:grid-cols-2">
            {a.vision ? (
              <div className="rounded-2xl border p-6">
                <Eye aria-hidden className="size-7 text-royal" />
                <h2 className="mt-4 text-xl font-bold text-deep">Our vision</h2>
                <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{a.vision}</p>
              </div>
            ) : null}
            {a.mission ? (
              <div className="rounded-2xl border p-6">
                <Target aria-hidden className="size-7 text-royal" />
                <h2 className="mt-4 text-xl font-bold text-deep">Our mission</h2>
                <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{a.mission}</p>
              </div>
            ) : null}
          </div>
        ) : null}

        {a.achievements.length ? (
          <section className="mt-16">
            <h2 className="text-2xl font-bold text-deep">Achievements</h2>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {a.achievements.map((x) => (
                <li key={x.title} className="flex gap-4 rounded-2xl border p-5">
                  <Trophy aria-hidden className="size-7 shrink-0 text-gold-600" />
                  <div>
                    <p className="font-heading font-bold text-deep">{x.title}</p>
                    {x.detail ? <p className="mt-1 text-sm text-muted-foreground">{x.detail}</p> : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {sections.map((s) => (
          <section key={s.id} className="mt-16">
            <h2 className="text-2xl font-bold text-deep">{s.title}</h2>
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {s.people.map((p) => <PersonCard key={p.id} p={p} />)}
            </ul>
          </section>
        ))}

        {galleries.map((k) => (
          <section key={k} className="mt-16">
            <h2 className="text-2xl font-bold text-deep">{GALLERY_LABELS[k]} gallery</h2>
            <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {a.galleries[k].map((g) => (
                <li key={g.path}>
                  <a href={img(g.path)} target="_blank" rel="noopener noreferrer" className="group block overflow-hidden rounded-xl border">
                    <div className="relative aspect-[4/3]">
                      <Image src={img(g.path)} alt={g.caption || `${GALLERY_LABELS[k]} photo`} fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover transition-transform group-hover:scale-105" />
                    </div>
                    {g.caption ? <p className="p-2 text-xs text-muted-foreground">{g.caption}</p> : null}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Container>
    </>
  );
}
