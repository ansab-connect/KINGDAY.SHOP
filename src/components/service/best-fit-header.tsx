import type { BestFitLegal } from "@/features/billing/settings-shared";

/**
 * BEST FIT identity for service documents (never KING DAY). Only the details configured in
 * Settings → Billing & legal details are printed; empty ones are left off, nothing is made up.
 */
export function BestFitHeader({ legal }: { legal: BestFitLegal }) {
  const contact = [legal.phone, legal.email].filter(Boolean).join(" · ");
  return (
    <div>
      <p className="font-heading text-2xl font-extrabold tracking-wide text-[#4B0082]">{legal.name || "BEST FIT"}</p>
      {legal.legal_name ? <p className="mt-1 text-sm font-semibold text-deep">{legal.legal_name}</p> : null}
      <p className="mt-1 text-xs leading-relaxed whitespace-pre-line text-muted-foreground">
        {legal.address}
        {legal.gstin ? <><br />GSTIN: {legal.gstin}</> : null}
        {contact ? <><br />{contact}</> : null}
      </p>
    </div>
  );
}
