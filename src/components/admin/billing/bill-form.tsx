"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { WarrantyPicker } from "@/components/admin/billing/warranty-picker";
import { HandCoins, Loader2, Minus, Package, Plus, Search, ShoppingBag, Trash2, Wrench } from "lucide-react";
import { CustomerPicker, EMPTY_CUSTOMER, type BillCustomer } from "@/components/admin/billing/customer-picker";
import { createAdvanceAction, createBillAction, openAdvancesAction, searchBillProductsAction, type BillProductHit, type OpenAdvance } from "@/features/billing/actions";
import { formatPaise } from "@/lib/format";
import { cn } from "@/lib/utils";

type Kind = "sale" | "service" | "advance";
type Pay = { key: number; method: (typeof METHODS)[number]["value"]; amount: string; reference: string; account?: string };
export type BankPick = { id: string; label: string; kind: "cash" | "bank"; is_default: boolean };
type Line = { key: number; variantId: string | null; description: string; sku?: string; qty: number; price: string; available?: number; warranty?: string };

const METHODS = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "bank_transfer", label: "Bank" },
  { value: "other", label: "Other" },
] as const;

const SERVICE_QUICK = ["Service charge", "Labour charge", "Battery replacement", "Charger", "Motor repair", "Wiring / switch repair", "Tyre / wheel", "Remote repair"];

const toPaise = (rupees: string) => Math.round((Number(rupees) || 0) * 100);

/** Bill drafts: kept on this device (browser storage) until saved as a bill or deleted. */
export type BillEdit = { id: string; number: string; kind: "sale" | "service"; customer: BillCustomer; vehicle: string; note: string; discount: string; billDate: string; pays: { method: string; amount: string; reference: string }[]; lines: { variantId: string | null; description: string; sku?: string; qty: number; price: string; warranty?: string }[] };
type Draft = { id: string; savedAt: string; label: string; state: { kind: Kind; customer: BillCustomer; extra: { vehicle: string; note: string }; pays: Pay[]; lines: Line[]; discount: string; billDate: string } };
const DRAFTS_KEY = "kd-bill-drafts";
const readDrafts = (): Draft[] => {
  try {
    return JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "[]") as Draft[];
  } catch {
    return [];
  }
};
const writeDrafts = (d: Draft[]) => localStorage.setItem(DRAFTS_KEY, JSON.stringify(d.slice(0, 30)));
/** Draft lines get fresh keys; a draft date older than 90 days falls back to today. */
function draftLines(ls: Line[]): Line[] {
  return ls.map((l) => ({ ...l, key: nextKey++ }));
}
function draftDate(d: string, today: string) {
  return d < new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10) ? today : d;
}
let nextKey = 1;

/**
 * Manual counter bill. Pick Sale (products from the catalogue, stock goes down) or Service
 * (labour, parts and charges). The database works out the totals and the bill number.
 */
export function BillForm({ initialKind, allowSale, allowService, banks = [], initialCustomer, edit }: { initialKind: Kind; allowSale: boolean; allowService: boolean; banks?: BankPick[]; initialCustomer?: BillCustomer; edit?: BillEdit }) {
  const bankAccounts = banks.filter((b) => b.kind === "bank");
  const defaultBank = (bankAccounts.find((b) => b.is_default) ?? bankAccounts[0])?.id ?? "";
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(edit ? edit.kind : allowSale ? initialKind : "service");
  const [customer, setCustomer] = useState<BillCustomer>(edit?.customer ?? initialCustomer ?? EMPTY_CUSTOMER);
  const [extra, setExtra] = useState(edit ? { vehicle: edit.vehicle, note: edit.note } : { vehicle: "", note: "" });
  const [pays, setPays] = useState<Pay[]>(() => (edit?.pays.length ? edit.pays.map((x, i) => ({ key: i, method: (METHODS.some((m) => m.value === x.method) ? x.method : "other") as Pay["method"], amount: x.amount, reference: x.reference })) : [{ key: 0, method: "cash", amount: edit ? "0" : "", reference: "" }]));
  const [lines, setLines] = useState<Line[]>(() => (edit ? edit.lines.map((l) => ({ ...l, key: nextKey++ })) : []));
  const [discount, setDiscount] = useState(edit?.discount ?? "");
  // India date, yyyy-mm-dd. A past date back-dates the bill (e.g. yesterday's sale entered today).
  const [today] = useState(() => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10));
  const [billDate, setBillDate] = useState(() => (edit ? draftDate(edit.billDate, today) : today));
  const [remind, setRemind] = useState<{ on: string; hour: 9 | 13 | 18 }>({ on: "", hour: 9 });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Open advances of this customer (sale bills only): ticked ones count as paid.
  const [advances, setAdvances] = useState<OpenAdvance[]>([]);
  const [skipAdv, setSkipAdv] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    if (kind === "sale" && customer.id) openAdvancesAction(customer.id).then((a) => live && (setAdvances(a), setSkipAdv([])));
    else Promise.resolve().then(() => live && setAdvances([]));
    return () => {
      live = false;
    };
  }, [kind, customer.id]);
  const usedAdv = advances.filter((a) => !skipAdv.includes(a.id));
  const advPaise = usedAdv.reduce((s, a) => s + a.amount, 0);

  const subtotal = lines.reduce((s, l) => s + l.qty * toPaise(l.price), 0);
  const disc = Math.min(toPaise(discount), subtotal);
  const total = subtotal - disc;
  // An empty amount means "the rest of the bill" for that payment row.
  const payAmounts: number[] = [];
  for (const pr of pays) {
    const before = advPaise + payAmounts.reduce((a, b) => a + b, 0);
    payAmounts.push(pr.amount === "" ? Math.max(total - before, 0) : toPaise(pr.amount));
  }
  const paidPaise = advPaise + payAmounts.reduce((a, b) => a + b, 0);
  const isAdvance = kind === "advance";
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftMsg, setDraftMsg] = useState<string | null>(null);
  useEffect(() => {
    const d = readDrafts();
    if (d.length) queueMicrotask(() => setDrafts(d));
  }, []);
  function saveDraft() {
    const id = draftId ?? `d${Date.now()}`;
    const label = `${customer.name || customer.code || "No customer"} · ${lines.length} item${lines.length === 1 ? "" : "s"}`;
    const d: Draft = { id, savedAt: new Date().toISOString(), label, state: { kind, customer, extra, pays, lines, discount, billDate } };
    const next = [d, ...readDrafts().filter((x) => x.id !== id)];
    writeDrafts(next);
    setDrafts(next);
    setDraftId(id);
    setDraftMsg("Draft saved on this device.");
  }
  function openDraft(d: Draft) {
    const s = d.state;
    setKind(s.kind);
    setCustomer(s.customer);
    setExtra(s.extra);
    setPays(s.pays);
    setLines(draftLines(s.lines));
    setDiscount(s.discount);
    setBillDate(draftDate(s.billDate, today));
    setDraftId(d.id);
    setDraftMsg(`Opened draft: ${d.label}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function deleteDraft(id: string) {
    const next = readDrafts().filter((x) => x.id !== id);
    writeDrafts(next);
    setDrafts(next);
    if (draftId === id) setDraftId(null);
  }
  const dropOpenDraft = () => {
    if (draftId) writeDrafts(readDrafts().filter((x) => x.id !== draftId));
  };
  const updatePay = (key: number, patch: Partial<Pay>) => setPays((ps) => ps.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  function switchKind(k: Kind) {
    if (k === kind) return;
    setKind(k);
    setLines([]);
    setError(null);
  }
  const update = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const add = (l: Omit<Line, "key">) => setLines((ls) => [...ls, { ...l, key: nextKey++ }]);

  function addProduct(hit: BillProductHit) {
    const existing = lines.find((l) => l.variantId === hit.variantId);
    if (existing) update(existing.key, { qty: Math.min(existing.qty + 1, Math.max(hit.available, 1)) });
    else add({ variantId: hit.variantId, description: hit.name, sku: hit.sku, qty: 1, price: String(hit.price / 100), available: hit.available });
  }

  function save() {
    setError(null);
    if (!customer.id && !(edit && customer.name.trim())) return setError("Choose the customer by Customer ID (or create a new one).");
    if (isAdvance) {
      const payments = pays.map((pr) => ({ method: pr.method, amount: toPaise(pr.amount), reference: pr.reference, account_id: pr.method === "cash" ? "" : (pr.account ?? defaultBank) })).filter((x) => x.amount > 0);
      if (!payments.length) return setError("Enter the advance amount.");
      if (!extra.note.trim()) return setError("Write what the advance is for (item, colour, date).");
      start(async () => {
        const r = await createAdvanceAction({ customer_id: customer.id!, note: extra.note, payments, remind_on: remind.on, remind_hour: remind.hour });
        if (!r.ok) return setError(r.error);
        router.push(`/admin/billing/advances?new=${encodeURIComponent(r.number)}`);
      });
      return;
    }
    if (paidPaise > total) return setError("Payments add up to more than the total.");
    if (!lines.length) return setError("Add at least one item.");
    if (lines.some((l) => !l.variantId && !l.description.trim())) return setError("Describe each item.");
    if (lines.some((l) => l.available !== undefined && l.qty > l.available)) return setError("Some items are more than the stock available.");
    start(async () => {
      const r = await createBillAction({
        kind,
        customer_id: customer.id,
        customer_name: customer.name || customer.code || "Customer",
        customer_phone: customer.phone,
        customer_address: customer.address,
        vehicle: kind === "service" ? extra.vehicle : "",
        note: extra.note,
        bill_date: billDate === today ? "" : billDate,
        advance_ids: kind === "sale" ? usedAdv.map((a) => a.id) : [],
        replaces: edit?.id,
        discount: disc,
        payments: pays.map((pr, i) => ({ method: pr.method, amount: payAmounts[i], reference: pr.reference, account_id: pr.method === "cash" ? "" : (pr.account ?? defaultBank) })).filter((x) => x.amount > 0),
        items: lines.map((l) => ({ variant_id: l.variantId, description: l.description, quantity: l.qty, unit_price: toPaise(l.price), warranty: l.warranty ?? "" })),
      });
      if (!r.ok) return setError(r.error);
      dropOpenDraft();
      router.push(`/admin/billing/${r.id}?new=1`);
    });
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="flex min-w-0 flex-col gap-6">
        {edit ? <p className="rounded-xl border border-gold bg-gold/10 px-4 py-3 text-sm font-medium text-deep">Editing bill {edit.number}. Change anything, then save: a new bill is made and {edit.number} is cancelled (its stock goes back first).</p> : null}
        {drafts.length ? (
          <section className="rounded-2xl border border-gold bg-gold/10 p-4 sm:p-5">
            <h2 className="font-heading text-base font-semibold text-deep">Drafts ({drafts.length})</h2>
            <ul className="mt-2 flex flex-col divide-y">
              {drafts.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="font-medium text-deep">{d.label}</span>
                    <span className="block text-xs text-muted-foreground">{d.state.kind} · saved {new Date(d.savedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}{draftId === d.id ? " · open now" : ""}</span>
                  </span>
                  <button type="button" onClick={() => openDraft(d)} className="h-9 rounded-lg bg-royal px-3 font-semibold text-white">Open</button>
                  <button type="button" onClick={() => deleteDraft(d.id)} className="h-9 rounded-lg border px-3 font-semibold text-danger">Delete</button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* 1. Bill type */}
        <section className="rounded-2xl border bg-card p-4 shadow-card sm:p-5">
          <h2 className="font-heading text-base font-semibold text-deep">1. Bill type</h2>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3" role="radiogroup" aria-label="Bill type">
            {([
              { k: "sale" as const, label: "Sale", hint: "Products from the shop", Icon: ShoppingBag, ok: allowSale },
              { k: "service" as const, label: "Service", hint: "Repair, labour, parts", Icon: Wrench, ok: allowService },
              { k: "advance" as const, label: "Advance", hint: "For a future sale", Icon: HandCoins, ok: allowSale },
            ]).map(({ k, label, hint, Icon, ok }) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                disabled={!ok}
                onClick={() => switchKind(k)}
                className={cn(
                  "flex items-center gap-3 rounded-xl border-2 p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-40 sm:p-4",
                  kind === k ? "border-royal bg-royal-50" : "border-border hover:border-royal-200",
                )}
              >
                <span className={cn("grid size-10 shrink-0 place-items-center rounded-lg", kind === k ? "bg-royal text-white" : "bg-muted text-royal")}>
                  <Icon aria-hidden className="size-5" />
                </span>
                <span>
                  <span className="block font-heading font-semibold text-deep">{k === "advance" ? label : `${label} bill`}</span>
                  <span className="block text-xs text-muted-foreground">{hint}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* 2. Customer */}
        <section className="rounded-2xl border bg-card p-4 shadow-card sm:p-5">
          <h2 className="font-heading text-base font-semibold text-deep">2. Customer ID</h2>
          {edit && !customer.id ? (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Name on bill</span><input value={customer.name} maxLength={120} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} className="h-10 rounded-lg border bg-white px-3 text-sm" /></label>
              <label className="flex flex-col gap-1 text-sm"><span className="font-medium text-deep">Phone</span><input value={customer.phone} maxLength={20} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} className="h-10 rounded-lg border bg-white px-3 text-sm" /></label>
              <label className="flex flex-col gap-1 text-sm sm:col-span-2"><span className="font-medium text-deep">Address</span><input value={customer.address} maxLength={500} onChange={(e) => setCustomer({ ...customer, address: e.target.value })} className="h-10 rounded-lg border bg-white px-3 text-sm" /></label>
              <p className="text-xs text-muted-foreground sm:col-span-2">Or search below to link a saved customer.</p>
            </div>
          ) : null}
          <CustomerPicker value={customer} onChange={setCustomer} />
          {kind === "service" ? (
            <Field label="Vehicle / product serviced" value={extra.vehicle} onChange={(v) => setExtra({ ...extra, vehicle: v })} placeholder="e.g. Kids Jeep 12V, red" maxLength={200} className="mt-3" />
          ) : null}
        </section>

        {/* 3. Items (or, for an advance, what it is for) */}
        {isAdvance ? (
          <section className="rounded-2xl border bg-card p-4 shadow-card sm:p-5">
            <h2 className="font-heading text-base font-semibold text-deep">3. Advance for</h2>
            <p className="mt-1 text-xs text-muted-foreground">Money taken now for a sale bill made later. It stays on the dashboard until that sale bill is made, and is taken off that bill automatically.</p>
            <textarea aria-label="What the advance is for" value={extra.note} maxLength={500} rows={3} onChange={(e) => setExtra({ ...extra, note: e.target.value })} placeholder="e.g. Kids jeep 12V red, delivery on 20 Dec" className="mt-3 w-full rounded-lg border px-3 py-2 text-sm outline-none focus:border-royal-300 focus:ring-3 focus:ring-royal-100" />
          </section>
        ) : (
        <section className="rounded-2xl border bg-card p-4 shadow-card sm:p-5">
          <h2 className="font-heading text-base font-semibold text-deep">3. {kind === "sale" ? "Products" : "Service items"}</h2>
          {kind === "sale" ? <ProductSearch onPick={addProduct} /> : (
            <div className="mt-3 flex flex-wrap gap-2">
              {SERVICE_QUICK.map((s) => (
                <button key={s} type="button" onClick={() => add({ variantId: null, description: s, qty: 1, price: "" })} className="rounded-full border px-3 py-1.5 text-sm font-medium text-deep hover:border-royal-200 hover:bg-royal-50">
                  + {s}
                </button>
              ))}
            </div>
          )}

          {lines.length ? (
            <ul className="mt-4 divide-y rounded-xl border">
              {lines.map((l) => {
                const over = l.available !== undefined && l.qty > l.available;
                return (
                  <li key={l.key} className="flex flex-wrap items-center gap-3 p-3">
                    <div className="min-w-0 flex-1 basis-56">
                      {l.variantId ? (
                        <>
                          <p className="truncate text-sm font-semibold text-deep">{l.description}</p>
                          <p className={cn("text-xs", over ? "font-semibold text-danger" : "text-muted-foreground")}>
                            {l.sku} · {l.available} in stock
                          </p>
                        </>
                      ) : (
                        <input
                          aria-label="Item description"
                          value={l.description}
                          maxLength={200}
                          onChange={(e) => update(l.key, { description: e.target.value })}
                          placeholder="Item / work done"
                          className="h-10 w-full rounded-lg border px-3 text-sm outline-none focus:border-royal-300 focus:ring-3 focus:ring-royal-100"
                        />
                      )}
                    </div>
                    <div className="flex items-center rounded-lg border">
                      <button type="button" aria-label="Less" onClick={() => update(l.key, { qty: Math.max(1, l.qty - 1) })} className="grid size-9 place-items-center text-deep hover:bg-muted">
                        <Minus aria-hidden className="size-4" />
                      </button>
                      <span className="w-8 text-center text-sm font-semibold tabular">{l.qty}</span>
                      <button type="button" aria-label="More" onClick={() => update(l.key, { qty: Math.min(999, l.qty + 1) })} className="grid size-9 place-items-center text-deep hover:bg-muted">
                        <Plus aria-hidden className="size-4" />
                      </button>
                    </div>
                    <label className="flex items-center gap-1 text-sm">
                      <span className="text-muted-foreground">₹</span>
                      <input
                        aria-label="Price each"
                        inputMode="decimal"
                        value={l.price}
                        onChange={(e) => update(l.key, { price: e.target.value.replace(/[^\d.]/g, "") })}
                        placeholder="Price"
                        className="h-10 w-24 rounded-lg border px-2 text-right text-sm tabular outline-none focus:border-royal-300 focus:ring-3 focus:ring-royal-100"
                      />
                    </label>
                    <span className="w-20 text-right text-sm font-semibold tabular">{formatPaise(l.qty * toPaise(l.price))}</span>
                    <button type="button" aria-label="Remove item" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="grid size-9 place-items-center rounded-lg text-danger hover:bg-danger-soft">
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                    {kind === "sale" ? <div className="basis-full"><WarrantyPicker value={l.warranty ?? ""} onChange={(w) => update(l.key, { warranty: w })} /></div> : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-4 rounded-xl bg-muted px-4 py-6 text-center text-sm text-muted-foreground">
              {kind === "sale" ? "Search a product above to add it." : "Tap an item above, or add your own."}
            </p>
          )}
          <button type="button" onClick={() => add({ variantId: null, description: "", qty: 1, price: "" })} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-royal hover:underline">
            <Plus aria-hidden className="size-4" /> Add {kind === "sale" ? "other item" : "item"}
          </button>
        </section>
        )}
      </div>

      {/* 4. Payment + summary */}
      <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
        <section className="rounded-2xl border bg-card p-4 shadow-card sm:p-5">
          <h2 className="font-heading text-base font-semibold text-deep">4. Payment</h2>
          {isAdvance ? null : (
          <dl className="mt-3 flex flex-col gap-2 text-sm">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Bill date</dt>
              <dd><input type="date" aria-label="Bill date" value={billDate} max={today} min={new Date(Date.parse(today) - 90 * 86_400_000).toISOString().slice(0, 10)} onChange={(e) => setBillDate(e.target.value || today)} className={cn("h-9 rounded-lg border px-2 text-sm tabular outline-none focus:border-royal-300", billDate !== today && "border-amber-400 bg-amber-50 font-semibold")} /></dd>
            </div>
            <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal</dt><dd className="tabular">{formatPaise(subtotal)}</dd></div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-muted-foreground">Discount (₹)</dt>
              <dd><input aria-label="Discount in rupees" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ""))} placeholder="0" className="h-9 w-24 rounded-lg border px-2 text-right tabular outline-none focus:border-royal-300" /></dd>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-bold text-deep"><dt>Total</dt><dd className="tabular">{formatPaise(total)}</dd></div>
          </dl>
          )}

          {usedAdv.length || advances.length ? (
            <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3">
              <p className="text-sm font-semibold text-amber-900">Advance already paid</p>
              <ul className="mt-1 flex flex-col gap-1">
                {advances.map((a) => (
                  <li key={a.id}>
                    <label className="flex items-start gap-2 text-sm">
                      <input type="checkbox" className="mt-1" checked={!skipAdv.includes(a.id)} onChange={(e) => setSkipAdv((xs) => (e.target.checked ? xs.filter((x) => x !== a.id) : [...xs, a.id]))} />
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold tabular">{formatPaise(a.amount)}</span> · {a.advance_number}
                        {a.note ? <span className="block truncate text-xs text-amber-900/80">{a.note}</span> : null}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="mt-4 text-sm font-medium text-deep">{isAdvance ? "Advance received" : "Payments"}</p>
          <ul className="mt-2 flex flex-col gap-2">
            {pays.map((pr, i) => (
              <li key={pr.key} className="rounded-xl border p-2">
                <div className="flex flex-wrap gap-1">
                  {METHODS.map((m) => (
                    <button key={m.value} type="button" aria-pressed={pr.method === m.value} onClick={() => updatePay(pr.key, { method: m.value })} className={cn("h-8 rounded-lg border px-2.5 text-xs font-semibold", pr.method === m.value ? "border-royal bg-royal text-white" : "hover:border-royal-200")}>
                      {m.label}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <span className="text-sm text-muted-foreground">₹</span>
                  <input
                    aria-label={`Payment ${i + 1} amount`}
                    inputMode="decimal"
                    value={pr.amount}
                    onChange={(e) => updatePay(pr.key, { amount: e.target.value.replace(/[^\d.]/g, "") })}
                    placeholder={String(payAmounts[i] / 100)}
                    className="h-9 w-24 rounded-lg border px-2 text-right text-sm tabular outline-none focus:border-royal-300"
                  />
                  {pr.method !== "cash" ? (
                    <input aria-label="Reference" value={pr.reference} maxLength={80} onChange={(e) => updatePay(pr.key, { reference: e.target.value })} placeholder="Ref / UTR (optional)" className="h-9 min-w-0 flex-1 rounded-lg border px-2 text-xs" />
                  ) : (
                    <span className="flex-1" />
                  )}
                  {pays.length > 1 ? (
                    <button type="button" aria-label="Remove payment" onClick={() => setPays((ps) => ps.filter((x) => x.key !== pr.key))} className="grid size-8 place-items-center rounded-lg text-danger hover:bg-danger-soft">
                      <Trash2 aria-hidden className="size-4" />
                    </button>
                  ) : null}
                </div>
                {pr.method !== "cash" && bankAccounts.length ? (
                  <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                    Into
                    <select aria-label="Into which bank" value={pr.account ?? defaultBank} onChange={(e) => updatePay(pr.key, { account: e.target.value })} className="h-8 min-w-0 flex-1 rounded-lg border bg-white px-2 text-xs font-semibold text-deep">
                      {bankAccounts.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
                    </select>
                  </label>
                ) : null}
              </li>
            ))}
          </ul>
          {pays.length < 6 ? (
            <button type="button" onClick={() => setPays((ps) => [...ps, { key: nextKey++, method: ps.some((x) => x.method === "cash") ? "upi" : "cash", amount: "", reference: "" }])} className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-royal hover:underline">
              <Plus aria-hidden className="size-4" /> Add another payment (split)
            </button>
          ) : null}
          {isAdvance ? (
            <>
            <p className="mt-2 text-sm font-semibold text-deep">Advance total {formatPaise(payAmounts.reduce((a, b) => a + b, 0))}</p>
            <div className="mt-3 flex flex-wrap items-end gap-2 rounded-xl border bg-muted/40 p-3 text-sm">
              <label className="flex flex-col gap-1"><span className="font-medium text-deep">Remind on (WhatsApp)</span>
                <input type="date" value={remind.on} min={today} onChange={(e) => setRemind({ ...remind, on: e.target.value })} className="h-9 rounded-lg border bg-white px-2" /></label>
              <label className="flex flex-col gap-1"><span className="font-medium text-deep">Time</span>
                <select value={remind.hour} onChange={(e) => setRemind({ ...remind, hour: Number(e.target.value) as 9 | 13 | 18 })} className="h-9 rounded-lg border bg-white px-2">
                  <option value={9}>9 AM</option><option value={13}>1 PM</option><option value={18}>6 PM</option>
                </select></label>
              <span className="text-xs text-muted-foreground">Reminds you and the customer every day from this date until the sale bill is made.</span>
            </div>
            </>
          ) : (
          <p className={cn("mt-2 text-xs", paidPaise > total ? "font-semibold text-danger" : "text-muted-foreground")}>
            Paid {formatPaise(paidPaise)} · {paidPaise > total ? `${formatPaise(paidPaise - total)} more than the total` : paidPaise >= total ? "Fully paid." : `Balance due ${formatPaise(total - paidPaise)}.`} An empty amount takes the rest; type 0 if not paid.
          </p>
          )}
          {isAdvance ? null : <Field label="Note on bill" value={extra.note} onChange={(v) => setExtra({ ...extra, note: v })} placeholder="Optional, e.g. warranty 6 months" maxLength={1000} className="mt-3" />}
        </section>

        {error ? <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-sm font-medium text-danger">{error}</p> : null}
        {draftMsg ? <p className="rounded-xl bg-success-soft px-4 py-2 text-sm text-success">{draftMsg}</p> : null}
        {isAdvance ? null : (
          <button type="button" onClick={saveDraft} disabled={pending} className="inline-flex h-11 items-center justify-center rounded-xl border-2 border-royal text-sm font-semibold text-royal hover:bg-royal-50 disabled:opacity-60">
            Save as draft (finish later)
          </button>
        )}
        <button type="button" onClick={save} disabled={pending} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-royal text-base font-semibold text-white shadow-lift hover:bg-royal-800 disabled:opacity-60">
          {pending ? <Loader2 aria-hidden className="size-5 animate-spin" /> : null} {isAdvance ? <>Save advance · {formatPaise(payAmounts.reduce((a, b) => a + b, 0))}</> : <>Save &amp; print bill · {formatPaise(total)}</>}
        </button>
      </aside>
    </div>
  );
}

function Field({ label, value, onChange, className, ...rest }: { label: string; value: string; onChange: (v: string) => void; className?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <label className={cn("flex flex-col gap-1 text-sm", className)}>
      <span className="font-medium text-deep">{label}</span>
      <input {...rest} value={value} onChange={(e) => onChange(e.target.value)} className="h-10 rounded-lg border px-3 outline-none focus:border-royal-300 focus:ring-3 focus:ring-royal-100" />
    </label>
  );
}

function ProductSearch({ onPick }: { onPick: (hit: BillProductHit) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<BillProductHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const id = ++seq.current;
    const t = window.setTimeout(async () => {
      setBusy(true);
      const r = await searchBillProductsAction(term);
      if (id === seq.current) {
        setHits(r);
        setBusy(false);
        setOpen(true);
      }
    }, 250);
    return () => window.clearTimeout(t);
  }, [q]);

  return (
    <div className="relative mt-3">
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <input
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          if (e.target.value.trim().length < 2) setOpen(false);
        }}
        onFocus={() => hits.length && setOpen(true)}
        placeholder="Search product name or SKU…"
        aria-label="Search products"
        className="h-11 w-full rounded-xl border bg-white pr-10 pl-9 text-sm outline-none focus:border-royal-300 focus:ring-3 focus:ring-royal-100"
      />
      {busy ? <Loader2 aria-hidden className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" /> : null}
      {open && q.trim().length >= 2 ? (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-xl border bg-card p-1 shadow-lift">
          {hits.length ? (
            hits.map((h) => (
              <li key={h.variantId}>
                <button
                  type="button"
                  disabled={h.available < 1}
                  onClick={() => {
                    onPick(h);
                    setOpen(false);
                    setQ("");
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Package aria-hidden className="size-4 shrink-0 text-royal" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-deep">{h.name}</span>
                    <span className="block text-xs text-muted-foreground">{h.sku} · {h.available > 0 ? `${h.available} in stock` : "Out of stock"}</span>
                  </span>
                  <span className="text-sm font-semibold tabular">{formatPaise(h.price)}</span>
                </button>
              </li>
            ))
          ) : busy ? null : (
            <li className="px-3 py-3 text-sm text-muted-foreground">No products found.</li>
          )}
        </ul>
      ) : null}
    </div>
  );
}
