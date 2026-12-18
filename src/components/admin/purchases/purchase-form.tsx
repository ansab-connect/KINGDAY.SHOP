"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera, Image as ImageIcon, Loader2, PackageCheck, Plus, Save, Sparkles, Trash2, X } from "lucide-react";
import { inputClass } from "@/components/admin/form/fields";
import { readBillPhotoAction, recordPurchaseAction, savePurchaseInvoiceAction } from "@/features/purchases/actions";
import { computePurchase, GST_RATES, matchVariant, PURCHASE_PAYMENT_MODES, type BillDraft, type PurchaseKind, type VariantOption } from "@/features/purchases/shared";
import { savePackageSizesAction, type PackageSizeRow } from "@/features/shipping/delhivery-actions";
import { formatPaise } from "@/lib/format";
import { optimizeImage, randomFileId } from "@/lib/image-optimize";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Line = { key: number; variant_id: string; description: string; quantity: string; unit_cost: string; gst_rate: string; discount: string; hsn: string; pkg_l?: string; pkg_w?: string; pkg_h?: string; pkg_kg?: string; pkg_type?: string };
let seq = 0;
const newLine = (p: Partial<Line> = {}): Line => ({ key: ++seq, variant_id: "", description: "", quantity: "1", unit_cost: "", gst_rate: "12", discount: "", hsn: "", ...p });
const PKG_TYPES = ["Box", "Polybag / flyer", "Carton (big)", "Gift box", "Bundle"];
/** Box sizes typed on product lines → saved on those products (for Delhivery). */
const pkgRows = (lines: Line[]): PackageSizeRow[] =>
  lines
    .filter((l) => l.variant_id && (l.pkg_l || l.pkg_w || l.pkg_h || l.pkg_kg || l.pkg_type))
    .map((l) => ({ variant_id: l.variant_id, length: l.pkg_l || null, width: l.pkg_w || null, height: l.pkg_h || null, weight: l.pkg_kg || null, type: l.pkg_type || null }));

/** Saved GST / estimation purchase opened for editing. Money in rupees. */
export type PurchaseFormInitial = {
  id: string;
  status: "draft" | "received";
  /** GST purchase: "website" = also adds website stock; "gst_only" = GST stock only. */
  stock_target?: "website" | "gst_only";
  /** Cash / bank account the payment went out of. */
  paid_from?: string;
  head: { supplier_name: string; supplier_gstin: string; supplier_bill_no: string; bill_date: string; payment_mode: string; paid: string; other_charges: string; notes: string; tax_type: "intra" | "inter"; place_of_supply: string };
  lines: Omit<Line, "key">[];
  image_path: string;
};
const num = (s: string) => (Number.isFinite(Number(s)) ? Number(s) : 0);
const today = () => new Date().toISOString().slice(0, 10);

/**
 * New purchase: either "Import bill" (photo → AI reads it → check → save) or type it in.
 * Lines linked to a product add that much stock when saved; other lines (freight,
 * packing) are just recorded. Costs are before GST.
 */
export function PurchaseForm({
  variants,
  suppliers,
  aiEnabled,
  kind,
  initial,
  banks = [],
}: {
  banks?: { id: string; label: string; kind: "cash" | "bank"; is_default: boolean }[];
  variants: VariantOption[];
  suppliers: { id: string; name: string; gstin: string | null }[];
  aiEnabled: boolean;
  /** "gst" / "estimate" = the 0057 workflow (draft → received); none = earlier one-step bill. */
  kind?: PurchaseKind;
  initial?: PurchaseFormInitial;
}) {
  const [clientKey] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : ""));
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [reading, setReading] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<{ path: string; preview: string } | null>(initial?.image_path ? { path: initial.image_path, preview: "" } : null);
  const [printedTotal, setPrintedTotal] = useState<number | null>(null);
  const [paidFrom, setPaidFrom] = useState(initial?.paid_from ?? "");
  const [stockTarget, setStockTarget] = useState<"website" | "gst_only">(initial?.stock_target ?? "website");
  const [head, setHead] = useState(
    initial?.head ?? {
      supplier_name: "",
      supplier_gstin: "",
      supplier_bill_no: "",
      bill_date: today(),
      payment_mode: "",
      paid: "",
      other_charges: "",
      notes: "",
      tax_type: "intra" as "intra" | "inter",
      place_of_supply: "32-Kerala",
    },
  );
  const [lines, setLines] = useState<Line[]>(() => (initial?.lines.length ? initial.lines.map((l) => newLine(l)) : [newLine(kind === "estimate" ? { gst_rate: "0" } : {})]));
  const setH = (k: keyof typeof head, v: string) => setHead((h) => ({ ...h, [k]: v }));
  const setLine = (key: number, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));

  const supplier = suppliers.find((s) => s.name.toLowerCase() === head.supplier_name.trim().toLowerCase()) ?? null;
  const typed = useMemo(
    () =>
      kind
        ? computePurchase(
            lines.map((l) => ({ quantity: num(l.quantity), unit_cost_paise: Math.round(num(l.unit_cost) * 100), discount_paise: Math.round(num(l.discount) * 100), gst_rate: num(l.gst_rate) })),
            kind,
            head.tax_type,
            Math.round(num(head.other_charges) * 100),
          )
        : null,
    [kind, lines, head.tax_type, head.other_charges],
  );
  const totals = useMemo(() => {
    if (typed) return { sub: typed.taxable, tax: typed.gst, other: Math.round(num(head.other_charges) * 100), total: typed.total };
    const sub = lines.reduce((s, l) => s + Math.round(num(l.unit_cost) * 100) * Math.max(0, Math.round(num(l.quantity))), 0);
    const tax = lines.reduce((s, l) => s + Math.round((Math.round(num(l.unit_cost) * 100) * Math.max(0, Math.round(num(l.quantity))) * num(l.gst_rate)) / 100), 0);
    const other = Math.round(num(head.other_charges) * 100);
    return { sub, tax, other, total: Math.max(0, sub + tax + other) };
  }, [typed, lines, head.other_charges]);
  const stockLines = lines.filter((l) => l.variant_id);
  const hiddenBought = [...new Set(stockLines.map((l) => variants.find((v) => v.id === l.variant_id)).filter((v) => v?.hidden).map((v) => v!.product))];
  const [showOnStore, setShowOnStore] = useState(false);

  async function importPhoto(file: File, readWithAi: boolean) {
    setNote(null);
    setReading("Uploading photo…");
    try {
      const img = await optimizeImage(file, 2000, 0.9);
      const path = `purchases/${randomFileId()}.${img.extension}`;
      const { error } = await createClient().storage.from("business-docs").upload(path, img.blob, { contentType: img.blob.type, upsert: false });
      if (error) throw new Error("Upload failed. Check your permission and try again.");
      setPhoto({ path, preview: URL.createObjectURL(img.blob) });
      if (!readWithAi) {
        setReading(null);
        return;
      }
      setReading("Reading the bill with AI… (about 10 seconds)");
      const r = await readBillPhotoAction(path);
      if (!r.ok) throw new Error(r.error);
      apply(r.data);
    } catch (e) {
      setNote({ kind: "error", text: e instanceof Error ? e.message : "Couldn't read the bill." });
    } finally {
      setReading(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function apply(d: BillDraft) {
    const known = suppliers.find((s) => (d.supplier_gstin && s.gstin === d.supplier_gstin) || s.name.toLowerCase() === d.supplier_name.toLowerCase());
    setHead((h) => ({
      ...h,
      supplier_name: known?.name ?? (d.supplier_name || h.supplier_name),
      supplier_gstin: d.supplier_gstin || known?.gstin || h.supplier_gstin,
      supplier_bill_no: d.supplier_bill_no || h.supplier_bill_no,
      bill_date: d.bill_date || h.bill_date,
      other_charges: d.other_charges ? String(d.other_charges) : h.other_charges,
    }));
    setLines(
      d.items.map((i) =>
        newLine({
          description: i.description,
          quantity: String(i.quantity),
          unit_cost: i.unit_cost ? String(i.unit_cost) : "",
          gst_rate: String(i.gst_rate),
          variant_id: matchVariant(i.description, variants)?.id ?? "",
        }),
      ),
    );
    setPrintedTotal(d.total || null);
    const matched = d.items.filter((i) => matchVariant(i.description, variants)).length;
    setNote({
      kind: "success",
      text: `Read ${d.items.length} item${d.items.length === 1 ? "" : "s"}; ${matched} matched to your products. Check every line (product, qty, cost, GST), pick products for the rest, then save.`,
    });
  }

  function saveTyped(receive: boolean) {
    if (!kind) return;
    setNote(null);
    start(async () => {
      const r = await savePurchaseInvoiceAction({
        id: initial?.id ?? "",
        client_key: initial ? "" : clientKey,
        purchase_type: kind,
        receive,
        show_on_store: showOnStore,
        stock_target: kind === "gst" ? stockTarget : "website",
        paid_from_account: paidFrom,
        tax_type: head.tax_type,
        place_of_supply: head.place_of_supply,
        supplier_id: supplier?.id ?? "",
        supplier_name: head.supplier_name,
        supplier_gstin: head.supplier_gstin,
        supplier_bill_no: head.supplier_bill_no,
        bill_date: head.bill_date,
        payment_mode: head.payment_mode as "",
        paid: head.paid || 0,
        other_charges: head.other_charges || 0,
        image_path: photo?.path ?? "",
        notes: head.notes,
        save_supplier: !supplier,
        items: lines.map((l) => ({ variant_id: l.variant_id, description: l.description || variants.find((v) => v.id === l.variant_id)?.label || "", hsn: l.hsn, quantity: l.quantity, unit_cost: l.unit_cost || 0, discount: l.discount || 0, gst_rate: kind === "gst" ? l.gst_rate : 0 })),
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        setNote({ kind: "error", text: r.error });
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      const sizes = pkgRows(lines);
      if (sizes.length) {
        const s = await savePackageSizesAction(sizes);
        if (!s.ok) window.alert(`Purchase saved. ${s.message}`);
      }
      router.push(`/admin/purchases/${r.data.id}?saved=${receive || initial?.status === "received" ? "received" : "draft"}`);
    });
  }

  function save() {
    setNote(null);
    start(async () => {
      const r = await recordPurchaseAction({
        supplier_id: supplier?.id ?? "",
        supplier_name: head.supplier_name,
        supplier_gstin: head.supplier_gstin,
        supplier_bill_no: head.supplier_bill_no,
        bill_date: head.bill_date,
        payment_mode: head.payment_mode as "",
        paid: head.paid || 0,
        other_charges: head.other_charges || 0,
        image_path: photo?.path ?? "",
        notes: head.notes,
        save_supplier: !supplier,
        items: lines.map((l) => ({ variant_id: l.variant_id, description: l.description || variants.find((v) => v.id === l.variant_id)?.label || "", quantity: l.quantity, unit_cost: l.unit_cost || 0, gst_rate: l.gst_rate })),
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        setNote({ kind: "error", text: r.error });
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      const sizes = pkgRows(lines);
      if (sizes.length) {
        const s = await savePackageSizesAction(sizes);
        if (!s.ok) window.alert(`Purchase saved. ${s.message}`);
      }
      router.push(`/admin/purchases/${r.data.id}?saved=1`);
    });
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_20rem]">
      <div className="flex min-w-0 flex-col gap-6">
        {/* Import bill */}
        <section className="overflow-hidden rounded-2xl border border-royal-200 bg-gradient-to-br from-royal-50 to-white p-5 shadow-card">
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-royal text-gold">
              <Sparkles aria-hidden className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="font-heading text-base font-bold text-deep">Import bill</h2>
              <p className="text-sm text-muted-foreground">Take a photo of the supplier&apos;s bill. The AI fills supplier, bill no., date and every item; you check and save.</p>
            </div>
          </div>
          <input
            ref={fileRef}
            id="bill-photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            className="sr-only"
            onChange={(e) => e.target.files?.[0] && importPhoto(e.target.files[0], aiEnabled)}
            disabled={Boolean(reading)}
          />
          {/* Same, from the gallery / files (no camera). */}
          <input
            id="bill-gallery"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(e) => { if (e.target.files?.[0]) importPhoto(e.target.files[0], aiEnabled); e.target.value = ""; }}
            disabled={Boolean(reading)}
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <label htmlFor="bill-photo" className={cn("inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg bg-royal px-5 text-sm font-semibold text-white hover:bg-royal-700", reading && "pointer-events-none opacity-60")}>
              {reading ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Camera aria-hidden className="size-4" />}
              {reading ?? (aiEnabled ? "Take bill photo" : "Attach bill photo")}
            </label>
            {!reading ? (
              <label htmlFor="bill-gallery" className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-royal bg-white px-5 text-sm font-semibold text-royal hover:bg-royal-50">
                <ImageIcon aria-hidden className="size-4" /> Choose from gallery
              </label>
            ) : null}
            {!aiEnabled ? <span className="text-xs text-muted-foreground">AI reading isn&apos;t set up; the photo is kept with the purchase.</span> : null}
            {photo ? (
              <span className="inline-flex items-center gap-2 rounded-lg border bg-white p-1 pr-2 text-xs">
                {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
                {photo.preview ? <img src={photo.preview} alt="Bill photo" className="size-10 rounded object-cover" /> : null}
                Photo attached
                <button type="button" onClick={() => setPhoto(null)} aria-label="Remove photo" className="grid size-6 place-items-center rounded hover:bg-muted">
                  <X className="size-3.5" />
                </button>
              </span>
            ) : null}
          </div>
        </section>

        {note ? <p role="status" className={cn("rounded-xl px-4 py-3 text-sm", note.kind === "error" ? "bg-danger-soft text-danger" : "bg-success-soft text-success")}>{note.text}</p> : null}

        {/* Bill details */}
        <section className="rounded-2xl border bg-white p-5 shadow-card">
          <h2 className="mb-4 font-heading text-base font-bold text-deep">Bill details</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Supplier" required error={errors.supplier_name}>
              <input list="suppliers" value={head.supplier_name} maxLength={120} onChange={(e) => setH("supplier_name", e.target.value)} placeholder="Type or pick a supplier" className={inputClass} />
              <datalist id="suppliers">
                {suppliers.map((s) => (
                  <option key={s.id} value={s.name} />
                ))}
              </datalist>
              {head.supplier_name && !supplier ? <span className="text-xs text-muted-foreground">New supplier: saved for next time.</span> : null}
            </Field>
            {kind === "estimate" ? null : <Field label="Supplier GSTIN" error={errors.supplier_gstin}>
              <input value={head.supplier_gstin} maxLength={15} onChange={(e) => setH("supplier_gstin", e.target.value.toUpperCase())} placeholder="32ABCDE1234F1Z5" className={cn(inputClass, "font-mono")} />
            </Field>}
            <Field label={kind === "gst" ? "Supplier invoice no." : kind === "estimate" ? "Estimate / bill no. (optional)" : "Supplier bill no."} required={kind === "gst"} error={errors.supplier_bill_no}>
              <input value={head.supplier_bill_no} maxLength={60} onChange={(e) => setH("supplier_bill_no", e.target.value)} className={inputClass} />
            </Field>
            <Field label="Bill date" required error={errors.bill_date}>
              <input type="date" value={head.bill_date} max={today()} onChange={(e) => setH("bill_date", e.target.value)} className={inputClass} />
            </Field>
            {kind === "gst" ? (
              <>
                <Field label="Tax type" required>
                  <select value={head.tax_type} onChange={(e) => setHead((h) => ({ ...h, tax_type: e.target.value as "intra" | "inter" }))} className={inputClass}>
                    <option value="intra">Within Kerala: CGST + SGST</option>
                    <option value="inter">From another state: IGST</option>
                  </select>
                </Field>
                <Field label="Place of supply">
                  <input value={head.place_of_supply} maxLength={60} onChange={(e) => setH("place_of_supply", e.target.value)} placeholder="32-Kerala" className={inputClass} />
                </Field>
                <fieldset className="sm:col-span-2">
                  <legend className="mb-1.5 text-sm font-medium text-deep">Where does this stock go?</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {([
                      ["website", "Website + GST stock", "Shows on the website and can be sold on a GST bill."],
                      ["gst_only", "GST stock only", "Not on the website. For small items or shop use; sold only on GST bills."],
                    ] as const).map(([v, t, d]) => (
                      <label key={v} className={cn("flex cursor-pointer gap-2 rounded-xl border p-3 text-sm", stockTarget === v ? "border-royal bg-royal-50/50" : "bg-white")}>
                        <input type="radio" name="stock_target" value={v} checked={stockTarget === v} onChange={() => setStockTarget(v)} className="mt-0.5" />
                        <span><span className="font-semibold text-deep">{t}</span><br /><span className="text-xs text-muted-foreground">{d}</span></span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              </>
            ) : null}
          </div>
        </section>

        {/* Items */}
        <section className="rounded-2xl border bg-white p-5 shadow-card">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-base font-bold text-deep">Items</h2>
            <span className="text-xs text-muted-foreground">{kind === "estimate" ? "Rate is per unit. Lines with a product add stock only when you mark the purchase received." : kind === "gst" ? "Rate is per unit, before GST. Discount is per line, before GST. Stock is added when marked received." : "Cost is per unit, before GST. Lines with a product add stock."}</span>
          </div>
          {errors.items ? <p className="mb-2 text-xs text-danger">{errors.items}</p> : null}
          <ul className="flex flex-col gap-3">
            {lines.map((l, i) => {
              const lineTotal = typed ? typed.lines[i].taxable : Math.round(num(l.unit_cost) * 100) * Math.max(0, Math.round(num(l.quantity)));
              const lineGst = typed ? typed.lines[i].gst : Math.round((lineTotal * num(l.gst_rate)) / 100);
              const err = (f: string) => errors[`items.${i}.${f}`];
              return (
                <li key={l.key} className={cn("rounded-xl border p-3", l.variant_id ? "border-success/40 bg-success-soft/20" : "bg-muted/20")}>
                  <div className="grid gap-2 md:grid-cols-[1.4fr_1fr]">
                    <VariantPicker variants={variants} value={l.variant_id} onChange={(variant_id) => setLine(l.key, { variant_id })} />
                    <input aria-label="Description on the bill" value={l.description} maxLength={200} placeholder="Description on the bill" onChange={(e) => setLine(l.key, { description: e.target.value })} className={inputClass} />
                  </div>
                  <div className={cn("mt-2 grid grid-cols-2 gap-2 sm:items-end", kind ? "sm:grid-cols-[5rem_7rem_6rem_6rem_6rem_1fr_auto]" : "sm:grid-cols-[6rem_8rem_7rem_1fr_auto]")}>
                    <Mini label="Qty" error={err("quantity")}>
                      <input inputMode="numeric" value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value.replace(/[^\d]/g, "") })} className={inputClass} />
                    </Mini>
                    <Mini label={kind === "estimate" ? "Rate ₹" : "Cost ₹ (before GST)"} error={err("unit_cost")}>
                      <input inputMode="decimal" value={l.unit_cost} onChange={(e) => setLine(l.key, { unit_cost: e.target.value.replace(/[^\d.]/g, "") })} className={inputClass} />
                    </Mini>
                    {kind ? (
                      <Mini label="Discount ₹" error={err("discount")}>
                        <input inputMode="decimal" value={l.discount} onChange={(e) => setLine(l.key, { discount: e.target.value.replace(/[^\d.]/g, "") })} className={inputClass} />
                      </Mini>
                    ) : null}
                    {kind === "gst" ? (
                      <Mini label="HSN" error={err("hsn")}>
                        <input inputMode="numeric" value={l.hsn} maxLength={8} onChange={(e) => setLine(l.key, { hsn: e.target.value.replace(/[^\d]/g, "") })} className={inputClass} />
                      </Mini>
                    ) : null}
                    {kind === "estimate" ? null : <Mini label="GST %" error={err("gst_rate")}>
                      <select value={l.gst_rate} onChange={(e) => setLine(l.key, { gst_rate: e.target.value })} className={inputClass}>
                        {[...GST_RATES].sort((a, b) => a - b).map((r) => (
                          <option key={r} value={String(r)}>{r}%</option>
                        ))}
                      </select>
                    </Mini>}
                    <p className="col-span-2 self-center text-sm sm:col-span-1">
                      <span className="text-muted-foreground">Line: </span>
                      <span className="font-semibold text-deep tabular">{formatPaise(lineTotal)}</span>
                      {kind === "estimate" ? null : <span className="text-xs text-muted-foreground"> + GST {formatPaise(lineGst)}</span>}
                    </p>
                    <button type="button" onClick={() => setLines((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [newLine()]))} aria-label="Remove line" className="grid size-10 place-items-center rounded-lg text-danger hover:bg-danger-soft">
                      <Trash2 className="size-4" />
                    </button>
                  </div>
                  {err("description") ? <p className="mt-1 text-xs text-danger">{err("description")}</p> : null}
                  {l.variant_id ? (
                    <details className="mt-2 text-xs">
                      <summary className="cursor-pointer font-medium text-royal">Box size for courier (optional, saved on the product)</summary>
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
                        {([["pkg_l", "Length cm"], ["pkg_w", "Width cm"], ["pkg_h", "Height cm"], ["pkg_kg", "Weight kg"]] as const).map(([k, label]) => (
                          <Mini key={k} label={label}>
                            <input inputMode="decimal" value={l[k] ?? ""} maxLength={7} onChange={(e) => setLine(l.key, { [k]: e.target.value.replace(/[^\d.]/g, "") })} className={inputClass} />
                          </Mini>
                        ))}
                        <Mini label="Box type">
                          <select value={l.pkg_type ?? ""} onChange={(e) => setLine(l.key, { pkg_type: e.target.value })} className={inputClass}>
                            <option value="">—</option>
                            {PKG_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                          </select>
                        </Mini>
                      </div>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <button type="button" onClick={() => setLines((ls) => [...ls, newLine({ gst_rate: ls[ls.length - 1]?.gst_rate ?? "12" })])} className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-lg border border-royal-200 px-3 text-sm font-semibold text-royal hover:bg-royal-50">
            <Plus aria-hidden className="size-4" /> Add item
          </button>
        </section>

        <section className="rounded-2xl border bg-white p-5 shadow-card">
          <h2 className="mb-4 font-heading text-base font-bold text-deep">Payment</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Paid by">
              <select value={head.payment_mode} onChange={(e) => setH("payment_mode", e.target.value)} className={inputClass}>
                <option value="">—</option>
                {PURCHASE_PAYMENT_MODES.map((m) => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </Field>
            <Field label="Amount paid (₹)">
              <input inputMode="decimal" value={head.paid} onChange={(e) => setH("paid", e.target.value.replace(/[^\d.]/g, ""))} className={inputClass} />
            </Field>
            {kind && banks.length ? (
              <Field label="Paid from (cash / bank)">
                <select value={paidFrom} onChange={(e) => setPaidFrom(e.target.value)} className={inputClass}>
                  <option value="">Auto (cash → Cash, others → default bank)</option>
                  {banks.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                </select>
              </Field>
            ) : null}
            <Field label="Freight / other / round-off (₹)" error={errors.other_charges}>
              <input inputMode="decimal" value={head.other_charges} onChange={(e) => setH("other_charges", e.target.value.replace(/[^\d.-]/g, ""))} className={inputClass} />
            </Field>
          </div>
          <Field label="Notes" className="mt-4">
            <textarea value={head.notes} maxLength={2000} rows={2} onChange={(e) => setH("notes", e.target.value)} className={cn(inputClass, "h-auto py-2")} />
          </Field>
        </section>
      </div>

      <aside className="flex flex-col gap-4 xl:sticky xl:top-24 xl:self-start">
        <section className="rounded-2xl border bg-white p-5 shadow-card">
          <h2 className="mb-3 font-heading text-base font-bold text-deep">Summary</h2>
          <dl className="grid gap-1.5 text-sm">
            <Row k="Items" v={`${lines.length}`} />
            <Row k={kind === "gst" && stockTarget === "gst_only" ? "GST stock only (not website)" : "Adds stock to"} v={`${stockLines.length} product line${stockLines.length === 1 ? "" : "s"} (${stockLines.reduce((s, l) => s + Math.round(num(l.quantity)), 0)} units)`} />
            {kind === "estimate" ? (
              <Row k="Items total" v={formatPaise(totals.sub)} />
            ) : (
              <>
                <Row k={kind ? "Taxable value" : "Before GST"} v={formatPaise(totals.sub)} />
                {typed && typed.discount ? <Row k="Discounts" v={`− ${formatPaise(typed.discount)}`} /> : null}
                {typed && head.tax_type === "intra" ? (
                  <>
                    <Row k="CGST" v={formatPaise(typed.cgst)} />
                    <Row k="SGST" v={formatPaise(typed.sgst)} />
                  </>
                ) : typed ? (
                  <Row k="IGST" v={formatPaise(typed.igst)} />
                ) : (
                  <Row k="GST" v={formatPaise(totals.tax)} />
                )}
              </>
            )}
            {totals.other ? <Row k="Other charges" v={formatPaise(totals.other)} /> : null}
            <div className="mt-1 flex justify-between border-t pt-2 text-base font-bold text-deep">
              <dt>Total</dt>
              <dd className="tabular">{formatPaise(totals.total)}</dd>
            </div>
            {printedTotal ? (
              <p className={cn("text-xs", Math.abs(printedTotal * 100 - totals.total) <= 100 ? "text-success" : "text-gold-700")}>
                Bill shows {formatPaise(Math.round(printedTotal * 100))}
                {Math.abs(printedTotal * 100 - totals.total) <= 100 ? " ✓ matches" : ": check the lines"}
              </p>
            ) : null}
          </dl>
          {kind ? (
            <div className="mt-4 flex flex-col gap-2">
              {hiddenBought.length && !(kind === "gst" && stockTarget === "gst_only") ? (
                <fieldset className="rounded-lg border border-gold/40 bg-gold-50 p-3 text-sm">
                  <legend className="px-1 text-xs font-semibold text-deep">Show on the website?</legend>
                  <p className="text-xs text-muted-foreground">Not on the website yet: {hiddenBought.join(", ")}</p>
                  <div className="mt-2 flex gap-2">
                    {[{ v: true, t: "Yes, show" }, { v: false, t: "No, keep hidden" }].map((o) => (
                      <label key={o.t} className={cn("flex flex-1 cursor-pointer items-center justify-center rounded-md border px-2 py-1.5 text-xs font-semibold", showOnStore === o.v ? "border-royal bg-royal/10 text-royal" : "bg-white text-deep")}>
                        <input type="radio" name="show-on-store" className="sr-only" checked={showOnStore === o.v} onChange={() => setShowOnStore(o.v)} />
                        {o.t}
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : null}
              {initial?.status === "received" ? (
                <button type="button" onClick={() => saveTyped(false)} disabled={pending || Boolean(reading)} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-royal text-sm font-semibold text-white hover:bg-royal-700 disabled:opacity-60">
                  {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Save aria-hidden className="size-4" />} Save changes
                </button>
              ) : (
                <>
                  <button type="button" onClick={() => saveTyped(true)} disabled={pending || Boolean(reading)} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-royal text-sm font-semibold text-white hover:bg-royal-700 disabled:opacity-60">
                    {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <PackageCheck aria-hidden className="size-4" />} Save &amp; mark received{stockLines.length ? " (adds stock)" : ""}
                  </button>
                  <button type="button" onClick={() => saveTyped(false)} disabled={pending || Boolean(reading)} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg border bg-white text-sm font-semibold text-deep disabled:opacity-60">
                    <Save aria-hidden className="size-4" /> Save as draft (no stock)
                  </button>
                </>
              )}
              <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                <PackageCheck aria-hidden className="mt-0.5 size-3.5 shrink-0" />
                {initial?.status === "received"
                  ? "Stock is corrected by the difference only (never added twice)."
                  : kind === "estimate"
                    ? "Estimation purchases carry no GST and never reach GST reports. Stock is added only when marked received."
                    : "Drafts add no stock and stay out of the GST Purchase Register."}
              </p>
            </div>
          ) : (
            <>
              <button type="button" onClick={save} disabled={pending || Boolean(reading)} className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-royal text-sm font-semibold text-white hover:bg-royal-700 disabled:opacity-60">
                {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Save aria-hidden className="size-4" />}
                Save purchase{stockLines.length ? " & add stock" : ""}
              </button>
              <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                <PackageCheck aria-hidden className="mt-0.5 size-3.5 shrink-0" /> Stock is added as soon as you save. Mistakes: correct them in Inventory.
              </p>
            </>
          )}
        </section>
      </aside>
    </div>
  );
}

/** Searchable product picker (name or SKU). */
function VariantPicker({ variants, value, onChange }: { variants: VariantOption[]; value: string; onChange: (id: string) => void }) {
  const current = variants.find((v) => v.id === value) ?? null;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return variants.slice(0, 30);
    return variants.filter((v) => `${v.label} ${v.sku}`.toLowerCase().includes(t)).slice(0, 30);
  }, [q, variants]);
  return (
    <div className="relative">
      <input
        aria-label="Product (adds stock)"
        value={open ? q : current ? `${current.label} (${current.sku})` : ""}
        placeholder="Pick product to add stock (optional)"
        onFocus={() => {
          setQ("");
          setOpen(true);
        }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => setQ(e.target.value)}
        className={cn(inputClass, current && !open && "border-success/60 font-medium")}
      />
      {open ? (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border bg-white p-1 shadow-lift">
          {current ? (
            <li>
              <button type="button" onMouseDown={() => onChange("")} className="w-full rounded px-2 py-1.5 text-left text-sm text-danger hover:bg-muted">
                No product (don&apos;t add stock)
              </button>
            </li>
          ) : null}
          {hits.map((v) => (
            <li key={v.id}>
              <button type="button" onMouseDown={() => onChange(v.id)} className={cn("w-full rounded px-2 py-1.5 text-left text-sm hover:bg-royal-50", v.id === value && "bg-royal-50 font-semibold")}>
                {v.label} <span className="font-mono text-xs text-muted-foreground">{v.sku}</span>
              </button>
            </li>
          ))}
          {!hits.length ? <li className="px-2 py-1.5 text-sm text-muted-foreground">No product matches.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

function Field({ label, required, error, className, children }: { label: string; required?: boolean; error?: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={cn("flex flex-col gap-1.5 text-sm", className)}>
      <span className="font-medium text-deep">
        {label}
        {required ? <span className="text-danger"> *</span> : null}
      </span>
      {children}
      {error ? <span className="text-xs text-danger">{error}</span> : null}
    </label>
  );
}

function Mini({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-xs">
      <span className="font-medium text-muted-foreground">{label}</span>
      {children}
      {error ? <span className="text-danger">{error}</span> : null}
    </label>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="text-right font-medium text-deep tabular">{v}</dd>
    </div>
  );
}
