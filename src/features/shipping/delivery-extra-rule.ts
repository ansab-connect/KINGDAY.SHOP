/** The store pays delivery up to this much (paise); the customer pays the rest. */
export const STORE_PAID_DELIVERY = 20000;

/** Customer's part of a courier rate (paise), rounded up to whole rupees. */
export function extraAbove(ratePaise: number, storePaid: number): number {
  const extra = ratePaise - storePaid;
  return extra > 0 ? Math.ceil(extra / 100) * 100 : 0;
}
