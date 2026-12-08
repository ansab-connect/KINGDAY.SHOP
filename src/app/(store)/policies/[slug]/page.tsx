import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageHero } from "@/components/store/page-hero";
import { Container } from "@/components/store/section";
import { getPolicies } from "@/features/marketing/policies";
import { isPolicySlug, POLICY_PAGES, policyBlocks } from "@/features/marketing/policies-config";
import { formatDate } from "@/lib/format";

/*
 * Policy pages. The text is written in Admin → Website → Policies; until a policy is
 * filled in, the page says it is being finalised.
 */
const policies = POLICY_PAGES;
const isPolicy = isPolicySlug;

export function generateStaticParams() {
  return Object.keys(policies).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/policies/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  if (!isPolicy(slug)) return { title: "Not found" };
  return { title: policies[slug].title, description: policies[slug].summary, alternates: { canonical: `/policies/${slug}` } };
}

async function PolicyContent({ params }: Pick<PageProps<"/policies/[slug]">, "params">) {
  const { slug } = await params;
  if (!isPolicy(slug)) notFound();
  const policy = policies[slug];
  const entry = (await getPolicies())[slug];
  const blocks = policyBlocks(entry.body);
  return (
    <>
      <PageHero title={policy.title} description={policy.summary} crumbs={[{ name: "Home", href: "/" }, { name: policy.title }]} />
      <Container className="py-12">
        {blocks.length ? (
          <article className="max-w-3xl rounded-2xl border bg-white p-6 text-sm leading-relaxed text-muted-foreground sm:p-8 sm:text-base">
            {blocks.map((b, i) =>
              b.kind === "h" ? (
                <h2 key={i} className="mt-6 mb-2 font-heading text-lg font-semibold text-deep first:mt-0">{b.text}</h2>
              ) : b.kind === "ul" ? (
                <ul key={i} className="my-3 list-disc space-y-1 pl-5">{b.items.map((t, j) => <li key={j}>{t}</li>)}</ul>
              ) : (
                <p key={i} className="my-3">{b.text}</p>
              ),
            )}
            {entry.updatedAt ? <p className="mt-6 text-xs">Last updated {formatDate(new Date(entry.updatedAt))}</p> : null}
          </article>
        ) : (
          <div className="max-w-2xl rounded-2xl border border-dashed p-8 text-muted-foreground">
            <p className="font-medium text-deep">This policy is being finalised.</p>
            <p className="mt-2 text-sm">
              The full {policy.title.toLowerCase()} will be published here soon. If you have a question in the meantime, please contact us.
            </p>
          </div>
        )}
      </Container>
    </>
  );
}

export default function PolicyPage(props: PageProps<"/policies/[slug]">) {
  return (
    <Suspense fallback={null}>
      <PolicyContent params={props.params} />
    </Suspense>
  );
}
