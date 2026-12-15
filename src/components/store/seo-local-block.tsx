import Link from "next/link";
import { KERALA_PLACES, ldScript } from "@/lib/seo";

/**
 * Plain-text buying guide + FAQ under a listing. Gives Google real words for
 * "<product> in Calicut / Kerala / India" searches, plus FAQPage JSON-LD.
 * Everything here must stay true for the store (no COD promise, no fake numbers).
 */
export function SeoLocalBlock({ keyword, links = [] }: { keyword: string; links?: { name: string; href: string }[] }) {
  const kw = keyword.toLowerCase();
  const faqs = [
    {
      q: `Where can I buy ${kw} in Calicut (Kozhikode)?`,
      a: `KING DAY is a kids' store in Kozhikode (Calicut), Kerala. You can visit the shop to see and test ${kw}, or order online at kingday.in and get it delivered home.`,
    },
    {
      q: `Do you deliver ${kw} across Kerala?`,
      a: `Yes. We deliver to all 14 districts of Kerala, including ${KERALA_PLACES.slice(1, 8).join(", ")} and more. Free delivery on online payment.`,
    },
    {
      q: `Do you deliver ${kw} all over India?`,
      a: `Yes. Order online and we ship across India. Delivery time depends on your PIN code and is shown at checkout.`,
    },
    {
      q: `Is EMI and warranty available?`,
      a: `EMI is available through Bajaj Finserv, and products come with the brand warranty plus service support from our team in Kozhikode.`,
    },
  ];
  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
  return (
    <section aria-labelledby="seo-guide" className="mt-12 rounded-2xl border bg-white p-5 text-sm leading-relaxed text-muted-foreground sm:p-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={ldScript(faqLd)} />
      <h2 id="seo-guide" className="font-heading text-lg font-bold text-deep sm:text-xl">
        Buy {keyword} in Calicut, Kerala &amp; across India
      </h2>
      <p className="mt-3">
        KING DAY is a kids&apos; store in Kozhikode (Calicut) for {kw}, kids electric cars and jeeps, electric bikes and cycles, bicycles,
        scooters, tricycles and toys. Shop online with delivery to every district of Kerala ({KERALA_PLACES.join(", ")}) and to cities all over
        India, or visit our Calicut store to see the products first.
      </p>
      {links.length ? (
        <p className="mt-3">
          Also see:{" "}
          {links.map((l, i) => (
            <span key={l.href}>
              {i ? ", " : ""}
              <Link href={l.href} className="font-semibold text-royal hover:underline">{l.name}</Link>
            </span>
          ))}
          .
        </p>
      ) : null}
      <h3 className="mt-6 font-heading text-base font-bold text-deep">Frequently asked questions</h3>
      <dl className="mt-3 grid gap-4 sm:grid-cols-2">
        {faqs.map((f) => (
          <div key={f.q}>
            <dt className="font-semibold text-deep">{f.q}</dt>
            <dd className="mt-1">{f.a}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
