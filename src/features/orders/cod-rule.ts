/**
 * Cash on delivery by product price (Admin → Settings). This is the main rule: a category
 * ("No cash on delivery") can only switch COD off on top of it, never back on.
 * Prices in paise; null = no limit on that side.
 */
export type CodPriceRule = { codEnabled: boolean; codMinPrice: number | null; codMaxPrice: number | null };

export const codPriceOk = (price: number, r: Pick<CodPriceRule, "codMinPrice" | "codMaxPrice">) =>
  (r.codMinPrice === null || price >= r.codMinPrice) && (r.codMaxPrice === null || price <= r.codMaxPrice);

/** COD allowed for one product price: store switch on, price inside the range, category allows it. */
export const codAllowed = (price: number, r: CodPriceRule, categoryNoCod = false) => r.codEnabled && !categoryNoCod && codPriceOk(price, r);

/** Product page badges ("Cash on delivery", "Free delivery") show only below ₹5,000. */
export const BADGE_PRICE_LIMIT = 500000;
