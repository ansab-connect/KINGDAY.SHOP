import { Camera } from "lucide-react";
import { RoyalMomentsGrid, type Moment } from "@/components/store/royal-moments-grid";
import { Container, SectionHeading } from "@/components/store/section";
import { parseSocialVideo } from "@/lib/social-video";
import { publicStorageUrl } from "@/lib/storage";
import { cn } from "@/lib/utils";

type Post = { kind?: "photo" | "video" | "instagram"; url: string; caption: string; image_path?: string; video_path?: string };

/**
 * "Royal Moments": Admin-managed photos, video clips and Instagram posts in a scattered grid
 * (first 8, then "View more"). The panel wears the live Season & Theme: STANDARD stays plain,
 * Christmas is solid red with gold.
 */
export function RoyalMomentsSection({ posts, decor, instagramUrl }: { posts: Post[]; decor: "none" | "christmas"; instagramUrl: string }) {
  const items: Moment[] = posts
    .map((p, i) => ({
      id: `${i}-${p.url || p.image_path || p.video_path}`,
      kind: p.kind ?? "instagram",
      caption: p.caption,
      href: p.url || null,
      image: publicStorageUrl("category-images", p.image_path || null),
      clip: publicStorageUrl("product-videos", p.video_path || null),
      embed: parseSocialVideo(p.url)?.embed ?? null,
    }))
    .filter((m) => (m.kind === "photo" ? m.image : m.kind === "video" ? m.clip : m.clip || m.embed));
  const xmas = decor === "christmas";

  return (
    <section className="pb-10 sm:pb-14">
      <Container>
        <div className={cn(xmas && "rounded-3xl bg-[#c8102e] px-4 py-8 ring-2 ring-gold/60 sm:px-8 sm:py-10")}>
          <SectionHeading
            eyebrow="@kingday.official"
            title="Royal Moments"
            description="Real rides, real smiles, from our KING DAY family."
            align="center"
            tone={xmas ? "dark" : "light"}
          />
          {items.length ? <RoyalMomentsGrid items={items} tone={xmas ? "christmas" : "royal"} /> : null}
          <div className="mt-6 flex justify-center">
            <a
              href={instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold shadow-sm hover:opacity-90",
                xmas ? "bg-white text-[#c8102e]" : "bg-gradient-to-r from-[#833AB4] via-[#E1306C] to-[#F77737] text-white",
              )}
            >
              <Camera aria-hidden className="size-4" /> Follow @kingday.official
            </a>
          </div>
        </div>
      </Container>
    </section>
  );
}
