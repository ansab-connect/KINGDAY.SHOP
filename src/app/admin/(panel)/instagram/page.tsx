import type { Metadata } from "next";
import { InstagramEditor } from "@/components/admin/instagram-editor";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { Card, CardContent } from "@/components/ui/card";
import { getInstagramPosts, INSTAGRAM_URL } from "@/features/marketing/instagram";

export const metadata: Metadata = { title: "Royal Moments (Instagram)" };

async function Content() {
  const posts = await getInstagramPosts();
  return (
    <>
      <PageHeader
        title="Royal Moments"
        description="The scattered photo & video gallery on the homepage. Add photos, short video clips and Instagram post/reel links. The first 8 show straight away; the rest open with “View more”."
      />
      <p className="mb-4 text-sm text-muted-foreground">
        Open{" "}
        <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-royal hover:underline">
          instagram.com/kingday.official
        </a>
        , open a post or reel, tap ⋯ → Copy link, and paste it into an “Instagram link” tile. Instagram tiles load the real post only when a visitor taps them.
      </p>
      <Card className="shadow-card">
        <CardContent>
          <InstagramEditor initial={posts} />
        </CardContent>
      </Card>
    </>
  );
}

export default function InstagramPage() {
  return (
    <StaffOnly module="cms">
      <Content />
    </StaffOnly>
  );
}
