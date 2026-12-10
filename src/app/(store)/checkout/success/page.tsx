import type { Metadata } from "next";
import { getCompany } from "@/features/company";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { CheckCircle2 } from "lucide-react";
import { PurchaseEvent } from "@/components/analytics/meta-pixel";
import { Container } from "@/components/store/section";
import { WhatsAppIcon } from "@/components/store/whatsapp-icon";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/features/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { formatPaise } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Order placed", robots: { index: false } };

async function Success({ searchParams }: PageProps<"/checkout/success">) {
  const company = await getCompany();
  const raw = (await searchParams).order;
  const number = typeof raw === "string" && /^KD[0-9]{6,}$/.test(raw) ? raw : null;
  if (!isSupabaseConfigured || !number) notFound();
  await requireUser("/account/orders");
  const supabase = await createClient();
  // RLS: customers can only read their own orders.
  const { data } = await supabase
    .from("orders")
    .select("order_number, grand_total, cod_advance, customer_name, payment_method, payment_status, order_items(sku, product_name, unit_price, quantity)")
    .eq("order_number", number)
    .maybeSingle();
  if (!data) notFound();
  const o = data as {
    order_number: string;
    grand_total: number;
    cod_advance?: number;
    customer_name: string;
    payment_method: string;
    payment_status: string;
    order_items: { sku: string; product_name: string; unit_price: number; quantity: number }[];
  };
  const online = o.payment_method === "razorpay";
  // Online orders only reach this page once the server has recorded the payment.
  if (online && o.payment_status !== "paid") redirect(`/checkout/payment?order=${o.order_number}`);
  const message = `Hi KING DAY, I just placed order ${o.order_number} (${formatPaise(o.grand_total)}, ${online ? "paid online" : "cash on delivery"}).`;

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center rounded-2xl border bg-white p-6 text-center shadow-card sm:p-10">
      <PurchaseEvent
        orderNumber={o.order_number}
        value={o.grand_total}
        items={(o.order_items ?? []).map((i) => ({ id: i.sku, name: i.product_name, price: i.unit_price, quantity: i.quantity }))}
      />
      <CheckCircle2 aria-hidden className="size-14 text-success" />
      <h1 className="mt-4 font-heading text-2xl font-bold text-deep">Thank you, your order is placed!</h1>
      <p className="mt-2 text-muted-foreground">
        Order <span className="font-semibold text-deep">{o.order_number}</span> · {online ? `${formatPaise(o.grand_total)} paid online` : o.cod_advance ? `${formatPaise(o.cod_advance)} advance paid · ${formatPaise(o.grand_total - o.cod_advance)} to pay on delivery` : `${formatPaise(o.grand_total)} to pay on delivery`}.
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        {online ? "Payment received and your order is confirmed. We'll update you when it ships." : "Our team will call you to confirm the delivery date."}
      </p>
      <p className="mt-2 text-xs text-muted-foreground">
        Questions? <a href={`mailto:${company.email}`} className="font-medium text-royal hover:underline">{company.email}</a>
      </p>
      <div className="mt-6 flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
        <Link href="/account/orders" className="inline-flex h-11 items-center justify-center rounded-full bg-royal px-5 text-sm font-semibold text-white hover:bg-royal-800">
          View my orders
        </Link>
        <a
          href={`https://wa.me/${company.whatsapp}?text=${encodeURIComponent(message)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-full border px-5 text-sm font-semibold text-deep hover:bg-muted"
        >
          <WhatsAppIcon className="size-4" /> Message us on WhatsApp
        </a>
      </div>
      <Link href="/shop" className="mt-4 text-sm text-muted-foreground hover:text-royal">Continue shopping</Link>
    </div>
  );
}

export default function OrderSuccessPage(props: PageProps<"/checkout/success">) {
  return (
    <Container className="py-10 sm:py-16">
      <Suspense fallback={<Skeleton className="mx-auto h-80 max-w-lg rounded-2xl" />}>
        <Success {...props} />
      </Suspense>
    </Container>
  );
}
