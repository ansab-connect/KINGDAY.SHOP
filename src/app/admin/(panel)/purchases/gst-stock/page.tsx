import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { StaffOnly } from "@/components/admin/staff-only";
import { getGstPurchasePicks } from "@/features/billing/gst-invoice-data";

export const metadata: Metadata = { title: "GST Stock" };

/** GST stock: bought on GST purchases minus sold on issued GST invoices. Kept apart from the website stock. */
async function Content() {
  const rows = await getGstPurchasePicks();
  return (
    <>
      <Link href="/admin/purchases/gst" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-royal">
        <ArrowLeft aria-hidden className="size-4" /> GST purchases
      </Link>
      <PageHeader title="GST Stock" description="What you bought on GST purchases, minus what you sold on GST invoices. Only this stock is offered on a GST sale bill; the website stock is separate." />
      <div className="overflow-x-auto rounded-2xl border bg-white shadow-card">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
            <tr><th className="px-3 py-2">Item</th><th className="px-3 py-2">HSN</th><th className="px-3 py-2">GST</th><th className="px-3 py-2 text-right">Bought</th><th className="px-3 py-2 text-right">Sold</th><th className="px-3 py-2 text-right">In stock</th></tr>
          </thead>
          <tbody>
            {rows.length ? rows.map((r) => (
              <tr key={r.key} className="border-t">
                <td className="px-3 py-2 font-medium text-deep">{r.name}</td>
                <td className="px-3 py-2">{r.hsn || "—"}</td>
                <td className="px-3 py-2">{r.rate}%</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.bought}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.bought - r.stock}</td>
                <td className={`px-3 py-2 text-right font-semibold tabular-nums ${r.stock <= 0 ? "text-danger" : "text-success"}`}>{r.stock}</td>
              </tr>
            )) : (
              <tr><td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">No GST stock yet. Mark a GST purchase received to add it.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <StaffOnly module="purchases">
      <Content />
    </StaffOnly>
  );
}
