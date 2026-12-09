import { FileText } from "lucide-react";
import { CancelGstInvoiceButton, CreateGstDraftButton, ReviseGstInvoiceButton } from "@/components/admin/billing/gst-invoice-buttons";
import { GstInvoiceEditor, type EditorDraft } from "@/components/admin/billing/gst-invoice-editor";
import { toShipTo } from "@/features/billing/gst-invoice";

type EditorBuyer = EditorDraft["buyer"];
import { canManageGst, getOrderGstInvoices, getGstPurchasePicks } from "@/features/billing/gst-invoice-data";
import { getBillingSettings } from "@/features/billing/settings";
import { formatDate, formatPaise } from "@/lib/format";

/**
 * Admin order page → GST tax invoice (MOTHERBITS TECHNOLOGIES LLP). Staff only: never shown to
 * customers and never sent automatically. Drafts stay out of GST Returns; issued invoices are
 * numbered MBT KD 000NN and frozen (cancel + new invoice to correct).
 */
export async function GstInvoiceCard({ orderId, legacy, fallback }: { orderId: string; legacy: React.ReactNode; fallback: React.ReactNode }) {
  const [invoices, settings, allowed, picks] = await Promise.all([getOrderGstInvoices(orderId), getBillingSettings(true), canManageGst(), getGstPurchasePicks()]);
  if (invoices === null) {
    // Database update 0056 not applied yet: keep the earlier GST bill box working.
    return (
      <div className="flex flex-col gap-3">
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">The new GST invoice (MBT KD numbering) needs database update 0056. Until then the earlier GST bill is used.</p>
        {fallback}
      </div>
    );
  }
  const s = settings.gstSeller;
  const sellerReady = Boolean(s.legal_name.trim() && s.address.trim() && s.gstin.trim());
  const n = settings.numbering;
  const nextNumber = n ? `${n.prefix}${String(n.next_value).padStart(n.pad, "0")}` : null;
  const draft = invoices.find((i) => i.status === "draft");
  const live = invoices.find((i) => i.status !== "cancelled");

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Admin / Accounts only. The customer gets the KING DAY estimate; this GST invoice is never shown to them or sent automatically.
        Buyer details come from the customer&apos;s <b>billing</b> details. GST is on products only, never on delivery or handling.
      </p>
      {invoices
        .filter((i) => i.status !== "draft")
        .map((i) => (
          <div key={i.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${i.status === "cancelled" ? "bg-muted/40 opacity-75" : "bg-white"}`}>
            <div>
              <p className="font-mono font-semibold text-deep">{i.invoice_number} {i.status === "cancelled" ? <span className="ml-1 rounded-full bg-danger-soft px-2 py-0.5 font-sans text-xs text-danger">Cancelled</span> : <span className="ml-1 rounded-full bg-success-soft px-2 py-0.5 font-sans text-xs text-success">Issued</span>}</p>
              <p className="text-xs text-muted-foreground">
                {i.invoice_date ? formatDate(new Date(`${i.invoice_date}T00:00:00`)) : ""} · {i.buyer?.name} · {formatPaise(i.grand_total)}
                {i.cancel_reason ? ` · Reason: ${i.cancel_reason}` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a href={`/admin/gst-invoices/${i.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold text-deep hover:bg-muted"><FileText className="size-4" /> PDF</a>
              <a href={`/admin/accounts/gst-invoices/${i.id}`} className="inline-flex h-9 items-center rounded-lg border px-3 text-xs font-semibold text-royal hover:bg-royal-50">Open in GST section</a>
              {i.status === "issued" && allowed ? <><ReviseGstInvoiceButton id={i.id} number={i.invoice_number ?? ""} /><CancelGstInvoiceButton id={i.id} number={i.invoice_number ?? ""} /></> : null}
            </div>
          </div>
        ))}
      {draft && allowed ? (
        <GstInvoiceEditor
          key={draft.id}
          picks={picks}
          sellerReady={sellerReady}
          nextNumber={nextNumber}
          initial={{
            id: draft.id,
            invoice_date: draft.invoice_date ?? "",
            tax_type: draft.tax_type,
            place_of_supply: draft.place_of_supply ?? "",
            prices_include_gst: draft.prices_include_gst,
            buyer: { ...{ name: "", phone: "", email: "", gstin: "", address: "", state: "" }, ...(draft.buyer as Partial<EditorBuyer>) },
            lines: draft.lines.map((l) => ({ name: l.name, hsn: l.hsn ?? "", qty: Number(l.qty), unit_price: Number(l.unit_price), discount: Number(l.discount ?? 0), rate: Number(l.rate) })),
            charges: draft.charges ?? [],
            notes: draft.notes ?? "",
            ship_to: toShipTo(draft.ship_to),
          }}
        />
      ) : draft ? (
        <p className="text-sm text-muted-foreground">A draft GST invoice exists. Only Accounts or order editors can open it.</p>
      ) : null}
      {!live && allowed ? <CreateGstDraftButton orderId={orderId} label={invoices.length ? "Make a new GST invoice" : "Make GST tax invoice"} /> : null}
      {legacy}
    </div>
  );
}
