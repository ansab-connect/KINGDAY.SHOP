/** Billing & legal details (Admin → Settings → Billing & legal details). Staff-only settings. */
export type EstimateHeader = { name: string; address: string; phone: string };
export type GstSeller = { legal_name: string; address: string; state: string; gstin: string; phone: string; email: string; pan: string };
export type BestFitLegal = { name: string; legal_name: string; address: string; phone: string; email: string; gstin: string };
export type BillingSettings = { estimate: EstimateHeader; gstSeller: GstSeller; bestFit: BestFitLegal; numbering: { prefix: string; pad: number; next_value: number } | null };

/** The owner's own details for the KING DAY estimate (given in the brief). */
export const ESTIMATE_DEFAULT: EstimateHeader = { name: "KING DAY", address: "Puthiyappalam, Kozhikode", phone: "9745939660" };
export const GST_SELLER_DEFAULT: GstSeller = { legal_name: "MOTHERBITS TECHNOLOGIES LLP", address: "", state: "Kerala", gstin: "", phone: "", email: "", pan: "" };
export const BEST_FIT_DEFAULT: BestFitLegal = { name: "BEST FIT", legal_name: "", address: "", phone: "", email: "", gstin: "" };

const pick = <T extends Record<string, string>>(base: T, v: unknown): T => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(Object.keys(base).map((k) => [k, typeof o[k] === "string" ? (o[k] as string) : base[k]])) as T;
};
export const parseEstimate = (v: unknown) => {
  const e = pick(ESTIMATE_DEFAULT, v);
  // The KING DAY estimate never carries the MOTHERBITS (GST seller) name.
  const mb = (x: string) => !x || /mother\s*bits/i.test(x);
  return { name: mb(e.name) ? ESTIMATE_DEFAULT.name : e.name, address: mb(e.address) ? ESTIMATE_DEFAULT.address : e.address, phone: e.phone || ESTIMATE_DEFAULT.phone };
};
export const parseGstSeller = (v: unknown) => pick(GST_SELLER_DEFAULT, v);
export const parseBestFit = (v: unknown) => pick(BEST_FIT_DEFAULT, v);
