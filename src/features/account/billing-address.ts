import { z } from "zod";

/** The customer's billing details (for bills / GST invoices). Kept apart from delivery addresses. */
export const billingAddressSchema = z.object({
  name: z.string().trim().min(2, "Enter the name for bills.").max(120),
  gstin: z.union([z.literal(""), z.string().trim().toUpperCase().regex(/^[0-9]{2}[A-Z0-9]{13}$/, "GSTIN should be 15 letters/numbers.")]).default(""),
  phone: z.union([z.literal(""), z.string().trim().regex(/^\+?[0-9 ]{7,20}$/, "Enter a valid phone number.")]).default(""),
  line1: z.string().trim().min(3, "Enter the address.").max(200),
  line2: z.string().trim().max(200).default(""),
  city: z.string().trim().min(2, "Enter the town / city.").max(80),
  state: z.string().trim().min(2, "Enter the state.").max(80),
  postal_code: z.string().trim().regex(/^[1-9][0-9]{5}$/, "Enter a 6-digit PIN code."),
});
export type BillingAddress = z.infer<typeof billingAddressSchema>;
