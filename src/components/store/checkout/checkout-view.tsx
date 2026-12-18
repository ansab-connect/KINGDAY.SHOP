"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Banknote, CheckCircle2, CreditCard, Loader2, Lock, MapPin, MessageCircle, Pencil, Plus, ShoppingBag, Store, Zap } from "lucide-react";
import { AddressForm } from "@/components/store/account/account-forms";
import { CartLine } from "@/components/store/cart-line";
import { openRazorpayCheckout } from "@/components/store/checkout/razorpay-checkout";
import { clearBuyNow, removeBuyNow, removeFromCart, setBuyNowQuantity, setCartQuantity, useBuyNow, useCart } from "@/features/cart/cart-store";
import { placeOrderAction, quoteOrderAction, type OrderQuote } from "@/features/orders/checkout-actions";
import type { Address } from "@/features/account/queries";
import { formatPaise } from "@/lib/format";
import { contentParams, track } from "@/lib/meta-pixel";
import { cn } from "@/lib/utils";
import { useCompany } from "@/components/company-provider";
import { whatsappLink } from "@/config/storefront";

type Settings = { flatShipping: number; freeShippingAbove: number | null; codEnabled: boolean; freeShippingPrepaid?: boolean };
type Method = "razorpay" | "cod";

const newKey = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined);

/**
 * Product checkout. "cart" checks out the browser cart; "buynow" checks out only the
 * product from the Buy now button (at its chosen quantity) and leaves the cart alone.
 * Totals shown are estimates; the database re-prices the order, checks stock and
 * applies shipping when it is placed.
 */
export function CheckoutView({
  addresses,
  settings,
  customer,
  onlineEnabled,
  testMode,
  mode = "cart",
  initialMethod,
  noCodVariants = [],
  codFees = {},
  codAdvances = {},
  codAdvance: advanceSetting = 0,
  guest = false,
  signInHref = "/login?next=/checkout",
  storeMode = false,
}: {
  addresses: Address[];
  settings: Settings;
  customer: { name: string; code: string; phone?: string };
  onlineEnabled: boolean;
  testMode: boolean;
  mode?: "cart" | "buynow";
  /** From the product page: Buy now (online) or Cash on delivery. */
  initialMethod?: Method;
  /** Variants whose category has cash on delivery switched off. */
  noCodVariants?: string[];
  /** Variant id → COD charge (paise) of its product; the order pays the highest once. */
  codFees?: Record<string, number>;
  /** Variant id → COD advance (paise) of its product; the cart pays the highest once. */
  codAdvances?: Record<string, number>;
  /** Cash on delivery: advance paid online at checkout (paise; 0 = none). */
  codAdvance?: number;
  /** Products / categories with the COD advance switched off: a cart with any of them pays none. */
  noAdvanceVariants?: string[];
  /** Not signed in: the address form also makes the account (name + mobile, no password). */
  guest?: boolean;
  signInHref?: string;
  /** Ordered from the shop counter QR: no COD advance. */
  storeMode?: boolean;
}) {
  const router = useRouter();
  const company = useCompany();
  const cartItems = useCart();
  const buyNowItems = useBuyNow();
  const buying = mode === "buynow";
  const items = buying ? buyNowItems : cartItems;
  const setQuantity = buying ? setBuyNowQuantity : setCartQuantity;
  const removeItem = buying ? removeBuyNow : removeFromCart;
  const [chosen, setChosen] = useState<string | null>(null);
  // New customers start with the address form open; a saved address is picked automatically.
  const [editing, setEditing] = useState<Address | "new" | null>(addresses.length ? null : "new");
  const addressId = chosen && addresses.some((a) => a.id === chosen) ? chosen : (addresses.find((a) => a.is_default)?.id ?? addresses[0]?.id ?? "");
  const setAddressId = setChosen;
  const [picking, setPicking] = useState(false);
  const selected = addresses.find((a) => a.id === addressId) ?? null;
  const [note, setNote] = useState("");
  // Shop counter orders: shipping is optional (the customer may take it now). The address is the billing address.
  const [collect, setCollect] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const codBlocked = items.some((i) => noCodVariants.includes(i.variantId));
  const codAdvance = Math.max(0, ...items.map((i) => codAdvances[i.variantId] ?? advanceSetting));
  const codOn = settings.codEnabled && !codBlocked;
  const codFee = Math.max(0, ...items.map((i) => codFees[i.variantId] ?? 0));
  const [picked, setMethod] = useState<Method>(
    initialMethod === "cod" && settings.codEnabled ? "cod" : onlineEnabled ? "razorpay" : "cod",
  );
  const method: Method = picked === "cod" && !codOn && onlineEnabled ? "razorpay" : picked;
  // InitiateCheckout once per checkout page view.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !items.length) return;
    started.current = true;
    track("InitiateCheckout", contentParams(items.map((i) => ({ id: i.sku, name: i.productName, price: i.price, quantity: i.quantity }))));
  }, [items]);
  // Exact totals (discount by payment method, delivery) from the same database function as the order.
  const [quote, setQuote] = useState<(OrderQuote & { sig: string }) | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [coupon, setCoupon] = useState("");
  const quotePin = /^\d{6}$/.test(selected?.postal_code?.trim() ?? "") ? (selected?.postal_code?.trim() as string) : "";
  const quoteSig = `${coupon}|${method}|${quotePin}|${items.map((i) => `${i.variantId}:${i.quantity}`).join(",")}`;
  useEffect(() => {
    if (!items.length) return;
    let alive = true;
    const t = window.setTimeout(() => {
      quoteOrderAction({ items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })), method, ...(coupon ? { coupon } : {}), ...(quotePin ? { pin: quotePin } : {}) })
        .then((q) => {
          if (alive && q) setQuote({ ...q, sig: quoteSig });
        })
        .catch(() => {});
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
    // quoteSig captures items and method.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteSig]);
  // One key per checkout attempt: a double click or network retry returns the same order.
  // A changed cart, address, method or note starts a new attempt.
  const attempt = useRef<{ sig: string; key: string | undefined } | null>(null);

  const fresh = quote?.sig === quoteSig ? quote : null;
  // Cash on delivery: each item costs its COD price (online price + the product's COD difference).
  const subtotal = items.reduce((s, i) => s + (i.price + (method === "cod" ? (codFees[i.variantId] ?? 0) : 0)) * i.quantity, 0);
  const discount = fresh?.discount ?? 0;
  // The server quote decides the total; delivery is whatever is left after the items.
  const shipping = fresh ? Math.max(fresh.total - subtotal + discount, 0) : (method === "razorpay" && settings.freeShippingPrepaid ? 0 : settings.freeShippingAbove !== null && subtotal >= settings.freeShippingAbove ? 0 : settings.flatShipping);
  const total = fresh?.total ?? subtotal - discount + shipping;

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-2xl border border-dashed px-6 py-16 text-center">
        <ShoppingBag aria-hidden className="size-10 text-royal-300" />
        <p className="mt-4 font-heading text-lg font-semibold text-deep">{buying ? "Nothing to buy right now" : "Your product cart is empty"}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {buying && cartItems.length ? (
            <Link href="/checkout" className="rounded-full border px-5 py-2.5 text-sm font-semibold text-deep hover:bg-muted">Check out your cart ({cartItems.length})</Link>
          ) : null}
          <Link href="/shop" className="rounded-full bg-royal px-5 py-2.5 text-sm font-semibold text-white">Continue shopping</Link>
        </div>
      </div>
    );
  }

  const place = () => {
    setError(null);
    const sig = [items.map((i) => `${i.variantId}:${i.quantity}`).join(","), addressId, method, note].join("|");
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: newKey() };
    const checkoutKey = attempt.current.key;
    // Payment details submitted (once per checkout attempt).
    track(
      "AddPaymentInfo",
      { ...contentParams(items.map((i) => ({ id: i.sku, name: i.productName, price: i.price, quantity: i.quantity })), total), payment_method: method === "razorpay" ? "online" : "cod" },
      checkoutKey ? `api-${checkoutKey}` : undefined,
    );
    start(async () => {
      const res = await placeOrderAction({
        items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        addressId,
        note: storeMode && collect ? `[Collect at shop – no shipping] ${note}`.trim() : note,
        paymentMethod: method,
        checkoutKey,
        ...(coupon && !fresh?.couponError ? { couponCode: coupon } : {}),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      // The order now holds the items (stock is reserved): they leave the cart, or the
      // Buy now item is cleared (the cart is left as it was).
      const clearCart = () => {
        if (buying) clearBuyNow();
        else for (const i of items) removeFromCart(i.variantId);
      };
      const order = encodeURIComponent(res.orderNumber);
      if (!res.payment) {
        clearCart();
        router.push(`/checkout/success?order=${order}`);
        return;
      }
      // Redirect-mode payment leaves this page, so clear the cart before opening it.
      clearCart();
      try {
        const outcome = await openRazorpayCheckout(res.payment);
        if (outcome.kind === "paid") router.push(`/checkout/success?order=${order}`);
        else router.push(`/checkout/payment?order=${order}${outcome.kind === "closed" && outcome.lastError ? "&failed=1" : ""}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't open the payment window.");
        router.push(`/checkout/payment?order=${order}`);
      }
    });
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
      <div className="flex min-w-0 flex-col gap-6">
        {storeMode ? (
          <p className="flex items-start gap-2 rounded-2xl border border-gold bg-gold/10 p-4 text-sm text-deep">
            <Store aria-hidden className="mt-0.5 size-4 shrink-0 text-royal" />
            <span><span className="font-semibold">Shop counter order.</span> No advance needed. Pay at the counter or on delivery.</span>
          </p>
        ) : null}
        {storeMode ? (
          <fieldset className="rounded-2xl border p-4 text-sm">
            <legend className="px-1 font-semibold text-deep">Shipping (optional)</legend>
            <label className="flex items-center gap-2 py-1"><input type="radio" name="kd-collect" checked={collect} onChange={() => setCollect(true)} /> I&apos;ll take it from the shop</label>
            <label className="flex items-center gap-2 py-1"><input type="radio" name="kd-collect" checked={!collect} onChange={() => setCollect(false)} /> Ship it to my address below</label>
          </fieldset>
        ) : null}
        {guest ? (
          <p className="text-sm text-muted-foreground">
            Have an account?{" "}
            <Link href={signInHref} className="font-semibold text-royal hover:underline">Sign in</Link>{" "}
            to use your saved addresses.
          </p>
        ) : null}
        <section aria-labelledby="addr-h" className="rounded-2xl border p-4 sm:p-5">
          <h2 id="addr-h" className="flex items-center gap-2 font-heading text-lg font-semibold text-deep">
            <MapPin aria-hidden className="size-5 text-royal" /> {storeMode && collect ? "Billing address (for your bill)" : "Delivery address"}
          </h2>
          {addresses.length && !picking && selected ? (
            // Returning customers: their address is ready; nothing to type.
            <div className="mt-4 rounded-xl border border-royal bg-royal-50/60 p-4 text-sm ring-1 ring-royal">
              <p className="flex items-center gap-2 text-xs font-semibold tracking-wide text-royal uppercase">
                <CheckCircle2 aria-hidden className="size-4" /> Deliver to
              </p>
              <p className="mt-2 font-semibold text-deep">
                {selected.full_name} <span className="font-normal text-muted-foreground">· {selected.phone}</span>
              </p>
              <p className="mt-1 leading-relaxed text-muted-foreground">
                {selected.line1}
                {selected.line2 ? `, ${selected.line2}` : ""}
                {selected.landmark ? `, near ${selected.landmark}` : ""}
                <br />
                {selected.city}, {selected.state} {selected.postal_code}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => setEditing(selected)} className="inline-flex h-9 items-center gap-1.5 rounded-full border bg-white px-4 text-sm font-semibold text-deep hover:bg-muted">
                  <Pencil aria-hidden className="size-3.5" /> Edit
                </button>
                {addresses.length > 1 ? (
                  <button type="button" onClick={() => setPicking(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full border bg-white px-4 text-sm font-semibold text-royal hover:bg-royal-50">
                    Change address ({addresses.length})
                  </button>
                ) : null}
              </div>
            </div>
          ) : addresses.length ? (
            <fieldset className="mt-4 grid gap-3 sm:grid-cols-2">
              <legend className="sr-only">Choose a delivery address</legend>
              {addresses.map((a) => (
                <div
                  key={a.id}
                  className={cn("relative flex gap-3 rounded-xl border p-4 text-sm", addressId === a.id ? "border-royal bg-royal-50/60 ring-1 ring-royal" : "hover:border-royal/40")}
                >
                  <input id={`addr-${a.id}`} type="radio" name="address" value={a.id} checked={addressId === a.id} onChange={() => {
                      setAddressId(a.id);
                      setPicking(false);
                    }} className="mt-1 size-4 accent-royal" />
                  <label htmlFor={`addr-${a.id}`} className="min-w-0 flex-1 cursor-pointer break-words pr-8">
                    <span className="block font-semibold text-deep">{a.label || a.full_name}</span>
                    <span className="block text-muted-foreground">
                      {a.full_name} · {a.phone}
                      <br />
                      {a.line1}
                      {a.line2 ? `, ${a.line2}` : ""}, {a.city} {a.postal_code}
                    </span>
                  </label>
                  <button type="button" onClick={() => setEditing(a)} aria-label={`Edit address ${a.label || a.full_name}`} className="absolute top-2 right-2 grid size-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-deep">
                    <Pencil aria-hidden className="size-3.5" />
                  </button>
                </div>
              ))}
            </fieldset>
          ) : (
            guest ? null : <p className="mt-2 text-sm text-muted-foreground">Add where we should deliver. It is saved to your account for next time.</p>
          )}
          {editing ? (
            <div className="mt-4">
              <AddressForm
                current={editing === "new" ? null : editing}
                firstAddress={addresses.length === 0}
                guest={guest}
                prefill={{ name: customer.name === "Customer" ? "" : customer.name, phone: customer.phone ?? "" }}
                compact
                onSaved={() => {
                  setEditing(null);
                  router.refresh();
                }}
                onCancel={addresses.length ? () => setEditing(null) : undefined}
              />
            </div>
          ) : (
            <button type="button" onClick={() => setEditing("new")} className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-royal hover:underline">
              <Plus aria-hidden className="size-4" /> Add a new address
            </button>
          )}
        </section>

        <section aria-labelledby="pay-h" className="rounded-2xl border p-4 sm:p-5">
          <h2 id="pay-h" className="flex items-center gap-2 font-heading text-lg font-semibold text-deep">
            <Banknote aria-hidden className="size-5 text-royal" /> Payment
          </h2>
          <fieldset className="mt-3 grid gap-3">
            <legend className="sr-only">Choose how to pay</legend>
            {onlineEnabled ? (
              <MethodOption
                checked={method === "razorpay"}
                onSelect={() => setMethod("razorpay")}
                icon={<CreditCard aria-hidden className="size-5 text-royal" />}
                title="Pay online"
                body="UPI (GPay, PhonePe, Paytm), debit/credit cards or net banking. Secured by Razorpay."
                badge={testMode ? "Test mode" : undefined}
              />
            ) : null}
            <MethodOption
              checked={method === "cod"}
              onSelect={() => setMethod("cod")}
              disabled={!codOn}
              icon={<Banknote aria-hidden className="size-5 text-royal" />}
              title="Cash on delivery"
              body={codOn ? "Our team calls you to confirm the order and delivery date." : codBlocked && settings.codEnabled ? "Not available for some items in your order. Please pay online or order on WhatsApp." : "Cash on delivery is paused right now."}
            />
            {(() => {
              const lines = items.map((i) => `• ${i.productName}${i.variantName ? ` (${i.variantName})` : ""} × ${i.quantity} = ${formatPaise(i.price * i.quantity)}`);
              const addr = selected ? `${selected.full_name}, ${selected.phone}, ${[selected.line1, selected.line2, selected.landmark].filter(Boolean).join(", ")}, ${selected.city} ${selected.postal_code}` : "";
              const msg = [
                `Hi ${company.name}, I want to order:`,
                ...lines,
                `Total: ${formatPaise(total)}`,
                coupon ? `Coupon: ${coupon}` : "",
                addr ? `Deliver to: ${addr}` : "",
                note ? `Note: ${note}` : "",
                `— ${customer.name}${customer.code ? ` (${customer.code})` : ""}`,
              ].filter(Boolean).join("\n");
              const href = whatsappLink(msg, company.whatsapp);
              return href ? (
                <a href={href} target="_blank" rel="noopener" className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-[#128C7E] hover:underline">
                  <MessageCircle aria-hidden className="size-4" /> Or order on WhatsApp
                </a>
              ) : null;
            })()}
          </fieldset>
          {method === "razorpay" && testMode ? (
            <p className="mt-3 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
              Test mode: no real money is charged. Use Razorpay test cards or the test UPI ID success@razorpay.
            </p>
          ) : null}
          <label className="mt-4 flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-deep">Note for our team (optional)</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={2}
              placeholder="e.g. Call after 5 pm"
              className="w-full rounded-lg border px-3 py-2 text-base outline-none focus-visible:border-royal focus-visible:ring-2 focus-visible:ring-royal/20 sm:text-sm"
            />
          </label>
        </section>
      </div>

      <aside className="h-fit rounded-2xl border p-5 lg:sticky lg:top-28">
        <h2 className="font-heading text-lg font-semibold text-deep">Order summary</h2>
        {buying ? (
          <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-royal-50 px-3 py-2 text-xs text-royal-800">
            <Zap aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Buy now: only this product is ordered. Your cart stays as it is
              {cartItems.length ? (
                <>
                  {" "}
                  (<Link href="/checkout" className="font-semibold underline underline-offset-2">check out the cart instead</Link>)
                </>
              ) : null}
              .
            </span>
          </p>
        ) : null}
        <ul className="mt-2 flex flex-col divide-y" aria-label="Products in this order">
          {items.map((i) => (
            <CartLine key={i.variantId} item={i} compact onQuantity={(q) => setQuantity(i.variantId, q)} onRemove={() => removeItem(i.variantId)} />
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          <input value={couponInput} onChange={(e) => setCouponInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} maxLength={24} placeholder="Coupon code" aria-label="Coupon code" className="h-10 min-w-0 flex-1 rounded-lg border px-3 text-sm uppercase" />
          {coupon ? (
            <button type="button" onClick={() => { setCoupon(""); setCouponInput(""); }} className="h-10 rounded-lg border px-3 text-sm font-semibold text-muted-foreground">Remove</button>
          ) : (
            <button type="button" disabled={!couponInput} onClick={() => setCoupon(couponInput)} className="h-10 rounded-lg bg-royal px-4 text-sm font-semibold text-white disabled:opacity-50">Apply</button>
          )}
        </div>
        {coupon && fresh?.couponError ? <p role="alert" className="mt-1 text-xs text-danger">{fresh.couponError}</p> : null}
        <dl className="mt-2 flex flex-col gap-2 border-t pt-3 text-sm" aria-live="polite">
          <div className="flex justify-between"><dt className="text-muted-foreground">Subtotal ({items.reduce((n, i) => n + i.quantity, 0)} item{items.reduce((n, i) => n + i.quantity, 0) === 1 ? "" : "s"})</dt><dd className="tabular">{formatPaise(subtotal)}</dd></div>
          {coupon && fresh && !fresh.couponError ? <div className="flex justify-between text-xs text-success"><dt>Coupon {coupon} applied</dt><dd /></div> : null}
          {discount ? (
            <div className="flex justify-between text-success"><dt>{coupon && fresh && !fresh.couponError ? "Discount (incl. coupon)" : method === "razorpay" ? "Prepaid discount" : "COD discount"}</dt><dd className="tabular">−{formatPaise(discount)}</dd></div>
          ) : null}
          <div className="flex justify-between"><dt className="text-muted-foreground">Delivery</dt><dd className="tabular">{shipping ? formatPaise(shipping) : "Free"}</dd></div>
          {method === "cod" && codFee ? <p className="text-xs text-muted-foreground">Cash on delivery price. Pay online to save {formatPaise(codFee)} or more.</p> : null}
          {method === "cod" && codAdvance ? (
            <div className="flex flex-col gap-2 rounded-xl border-2 border-gold bg-gold/10 p-3 text-sm text-deep">
              <p className="font-bold">How Cash on Delivery works</p>
              <div className="flex justify-between font-semibold"><span>1. Pay now (online) to confirm</span><span className="tabular">{formatPaise(Math.min(codAdvance, total))}</span></div>
              <div className="flex justify-between font-semibold"><span>2. Pay in cash at delivery</span><span className="tabular">{formatPaise(Math.max(total - codAdvance, 0))}</span></div>
              <p className="text-xs text-muted-foreground">The advance is part of your total, not an extra charge. It is not refunded if the parcel is refused.</p>
            </div>
          ) : null}
          <div className="flex justify-between border-t pt-3 text-base font-semibold text-deep"><dt>{method === "razorpay" ? "Total to pay now" : "Total (COD)"}</dt><dd className="tabular">{formatPaise(total)}</dd></div>
        </dl>
        {guest ? null : <p className="mt-3 text-xs text-muted-foreground">Ordering as {customer.name}{customer.code ? ` · ${customer.code}` : ""}. Prices are confirmed when you place the order.</p>}
        {!addressId ? <p className="mt-3 text-xs text-warning">{guest ? "Fill in your name and delivery address, then tap Continue." : "Add a delivery address to continue."}</p> : null}
        {error ? (
          <p role="alert" className="mt-3 flex items-start gap-1.5 rounded-lg bg-danger-soft p-3 text-sm text-danger">
            <AlertCircle aria-hidden className="mt-0.5 size-4 shrink-0" /> {error}
          </p>
        ) : null}
        <button
          type="button"
          onClick={place}
          disabled={pending || !addressId || (method === "cod" && !codOn)}
          className="mt-4 inline-flex min-h-13 w-full items-center justify-center gap-2 rounded-full bg-gold px-5 py-3.5 text-sm font-bold tracking-wide text-deep uppercase hover:bg-gold-300 disabled:opacity-60"
        >
          {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          {pending ? (method === "razorpay" ? "Opening secure payment…" : "Placing order…") : method === "razorpay" ? <><Lock aria-hidden className="size-4" /> Pay {formatPaise(total)}</> : codAdvance ? <><Lock aria-hidden className="size-4" /> Pay {formatPaise(Math.min(codAdvance, total))} now · rest on delivery</> : "Place order"}
        </button>
        {!codOn && !onlineEnabled ? <p className="mt-2 text-xs text-danger">Cash on delivery is paused. Please order on WhatsApp from your cart.</p> : null}
      </aside>
      {/* Phones: total and the order button always in view (no scrolling to find it). */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 border-t bg-white px-4 py-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] lg:hidden" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
        <div className="min-w-0">
          <p className="text-[11px] text-muted-foreground">{method === "cod" && codAdvance ? "Pay now (advance)" : "Total"}</p>
          <p className="font-heading text-lg font-bold text-deep tabular-nums">{formatPaise(method === "cod" && codAdvance ? Math.min(codAdvance, total) : total)}</p>
        </div>
        <button
          type="button"
          onClick={place}
          disabled={pending || !addressId || (method === "cod" && !codOn)}
          className="ml-auto inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-gold px-4 text-sm font-bold tracking-wide text-deep uppercase disabled:opacity-60"
        >
          {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
          {pending ? "Please wait…" : method === "razorpay" ? "Pay now" : codAdvance ? "Pay advance" : "Place order"}
        </button>
      </div>
      <div aria-hidden className="h-20 lg:hidden" />
    </div>
  );
}

function MethodOption({
  checked,
  onSelect,
  disabled,
  icon,
  title,
  body,
  badge,
}: {
  checked: boolean;
  onSelect: () => void;
  disabled?: boolean;
  icon: React.ReactNode;
  title: string;
  body: string;
  badge?: string;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer gap-3 rounded-xl border p-4 text-sm",
        checked ? "border-royal bg-royal-50/60 ring-1 ring-royal" : "hover:border-royal/40",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <input type="radio" name="payment" checked={checked} disabled={disabled} onChange={onSelect} className="mt-1 size-4 accent-royal" />
      <span className="min-w-0">
        <span className="flex flex-wrap items-center gap-2 font-semibold text-deep">
          {icon} {title}
          {badge ? <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[0.7rem] font-semibold text-warning">{badge}</span> : null}
        </span>
        <span className="mt-1 block text-muted-foreground">{body}</span>
      </span>
    </label>
  );
}
