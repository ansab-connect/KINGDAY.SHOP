import Link from "next/link";
import { ArrowRight, Calculator, Receipt } from "lucide-react";

type Option = { href: string; list: string; listLabel: string; title: string; text: string };

/** Sale bill / Purchase: first ask GST or Estimate, then go to that book. */
export function BillTypeChoice({ heading, text, gst, estimate }: { heading: string; text: string; gst: Option; estimate: Option }) {
  const card = (o: Option, Icon: typeof Receipt, tone: string) => (
    <div className="flex flex-col rounded-2xl border bg-card p-5 shadow-card">
      <span className={`grid size-11 place-items-center rounded-xl ${tone}`}><Icon aria-hidden className="size-5" /></span>
      <h2 className="mt-3 font-heading text-lg font-semibold text-deep">{o.title}</h2>
      <p className="mt-1 flex-1 text-sm text-muted-foreground">{o.text}</p>
      <Link href={o.href} className="mt-4 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-royal px-5 text-sm font-semibold text-white hover:bg-royal-800">
        {o.title} <ArrowRight aria-hidden className="size-4" />
      </Link>
      <Link href={o.list} className="mt-2 text-center text-sm font-medium text-royal hover:underline">{o.listLabel}</Link>
    </div>
  );
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="font-heading text-2xl font-semibold text-deep">{heading}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {card(gst, Receipt, "bg-royal-50 text-royal")}
        {card(estimate, Calculator, "bg-amber-50 text-amber-700")}
      </div>
    </div>
  );
}
