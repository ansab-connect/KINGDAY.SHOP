/** Store settings editable from Admin → Settings (keys match supabase/seed.sql). */
export const EDITABLE_SETTINGS = {
  "store.name": { label: "Store name", kind: "text", isPublic: true },
  "store.tagline": { label: "Tagline", kind: "text", isPublic: true },
  "checkout.cod_enabled": { label: "Cash on delivery enabled", kind: "boolean", isPublic: true },
  "checkout.cod_advance_enabled": { label: "COD advance (confirmation payment) enabled", kind: "boolean", isPublic: true },
  "checkout.cod_min_price": { label: "COD only for products priced FROM (₹, blank = no minimum) — main COD rule; a category can only switch COD off", kind: "rupees", isPublic: true },
  "checkout.cod_max_price": { label: "COD only for products priced UP TO (₹, blank = no limit) — main COD rule", kind: "rupees", isPublic: true },
  "checkout.cod_max_order_value": { label: "COD max order value (₹)", kind: "rupees", isPublic: false },
  "shipping.flat_rate": { label: "Flat shipping rate (₹)", kind: "rupees", isPublic: true },
  "shipping.free_shipping_threshold": { label: "Free shipping above (₹, blank = never)", kind: "rupees", isPublic: true },
  "tax.prices_include_gst": { label: "Prices include GST", kind: "boolean", isPublic: true },
  "alerts.whatsapp_numbers": { label: "WhatsApp alert numbers for new orders / service (comma separated, e.g. 919876543210, 919812345678; blank = none)", kind: "optional_text", isPublic: false },
  "auth.otp_template": { label: "WhatsApp OTP login template (Meta 'Authentication' template name; blank = OTP login off)", kind: "optional_text", isPublic: false },
  "alerts.whatsapp_template": { label: "Approved WhatsApp template for alerts (one {{1}} text; blank = only free 24-hour messages)", kind: "optional_text", isPublic: false },
  "tax.gst_invoice_enabled": { label: "GST invoice (new orders get a GST tax invoice from the legal business name and GSTIN)", kind: "boolean", isPublic: false },
  "service.basic_charge": { label: "Default basic service charge (₹)", kind: "rupees", isPublic: true },
} as const;

/**
 * System settings: Super Admin only (the database blocks "system.*" keys for everyone else,
 * migration 0022). Read by the password reset workflow (Update 01, Phase 07).
 */
export const SYSTEM_SETTINGS = {
  "system.password_reset_mode": {
    label: "Password resets",
    kind: "choice",
    options: [
      { value: "approval", label: "Super Admin approves each reset" },
      { value: "automatic", label: "Email accounts reset by emailed link (needs email set up)" },
    ],
    fallback: "approval",
  },
  "system.password_reset_expiry_hours": { label: "Reset request expires after (hours)", kind: "hours", min: 1, max: 168, fallback: 48 },
} as const;
export type SystemSettingKey = keyof typeof SYSTEM_SETTINGS;
