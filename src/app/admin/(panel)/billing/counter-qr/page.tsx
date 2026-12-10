import type { Metadata } from "next";
import Link from "next/link";
import QRCode from "qrcode";
import { ArrowLeft } from "lucide-react";
import { ActionForm } from "@/components/forms/action-form";
import { PageHeader } from "@/components/admin/page-header";
import { PrintButton } from "@/components/admin/print-button";
import { StaffOnly } from "@/components/admin/staff-only";
import { siteConfig } from "@/config/site";
import { can, getCurrentUser } from "@/features/auth/session";
import { getStoreKey, storeLink, STORE_MODE_HOURS } from "@/features/orders/store-mode";
import { rotateStoreKeyAction } from "@/features/orders/store-mode-actions";

export const metadata: Metadata = { title: "Counter QR" };

const SITE = siteConfig.url.replace("://kingday.in", "://www.kingday.in");

async function CounterQr() {
  const [key, me] = await Promise.all([getStoreKey(), getCurrentUser()]);
  const link = key ? storeLink(SITE, key) : null;
  const svg = link ? await QRCode.toString(link, { type: "svg", margin: 2, errorCorrectionLevel: "M" }) : null;
  return (
    <>
      <Link href="/admin/billing" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-royal print:hidden">
        <ArrowLeft aria-hidden className="size-4" /> Billing
      </Link>
      <div className="print:hidden">
        <PageHeader
          title="Counter QR"
          description={`Walk-in customers scan this and order on the website themselves: no manual bill. Their orders are marked "Store", need no ₹199 advance and are not counted as Meta ad sales. Works for ${STORE_MODE_HOURS} hours after scanning.`}
          actions={<PrintButton label="Print QR" />}
        />
      </div>
      {svg && link ? (
        <div className="mx-auto flex max-w-sm flex-col items-center rounded-2xl border bg-white p-6 text-center print:border-0">
          <p className="font-heading text-2xl font-bold text-deep">KING DAY</p>
          <p className="mt-1 text-sm text-deep">Scan to order · സ്കാൻ ചെയ്ത് ഓർഡർ ചെയ്യൂ</p>
          <div className="mt-4 w-64 [&>svg]:h-auto [&>svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="mt-3 text-xs text-muted-foreground">Name, mobile and address · no password</p>
        </div>
      ) : (
        <p className="rounded-2xl border bg-card p-6 text-sm text-muted-foreground">The counter QR isn&apos;t set up yet. Apply database migration 0062, then reload.</p>
      )}
      {me && can(me, "settings", "edit") ? (
        <div className="mx-auto mt-6 max-w-sm print:hidden">
          <ActionForm
            action={rotateStoreKeyAction}
            submitLabel="Make a new QR"
            pendingLabel="Making…"
            confirm="The QR printed now will stop working for store orders. Make a new one?"
            submitClassName="bg-transparent border text-deep hover:bg-muted"
          >
            <p className="text-xs text-muted-foreground">If a photo of the QR gets shared outside the shop, make a new one.</p>
          </ActionForm>
        </div>
      ) : null}
    </>
  );
}

export default function CounterQrPage() {
  return (
    <StaffOnly module="orders">
      <CounterQr />
    </StaffOnly>
  );
}
