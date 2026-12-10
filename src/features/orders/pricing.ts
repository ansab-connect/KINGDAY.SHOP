/**
 * Display estimate of what the database's price_order() charges: a per-line % discount by
 * payment method (rounded half up), free delivery for prepaid orders when enabled, and the
 * COD charge (cash on delivery only; counted in shipping, like the database).
 * The database recalculates every order; this only keeps the product page instant.
 */
export type PriceSettings = { flatShipping: number; freeShippingAbove: number | null; freeShippingPrepaid: boolean; codFee?: number };

export function estimateTotals(price: number, quantity: number, pct: number, prepaid: boolean, s: PriceSettings) {
  const subtotal = price * quantity;
  // codFee = online-payment saving per unit (prepaid price = price - codFee).
  const saving = prepaid ? Math.min(Math.max(s.codFee ?? 0, 0), price) * quantity : 0;
  const discount = Math.min(Math.round((subtotal * pct) / 100) + saving, subtotal);
  const delivery = prepaid && s.freeShippingPrepaid ? 0 : s.freeShippingAbove !== null && subtotal >= s.freeShippingAbove ? 0 : s.flatShipping;
  const codFee = prepaid ? 0 : Math.max(s.codFee ?? 0, 0);
  const shipping = delivery;
  return { subtotal, discount, shipping, codFee, total: subtotal - discount + shipping };
}
