/**
 * The shop's own call and WhatsApp numbers, added under every text message to a customer.
 * Customers chat with the AI number, which isn't the shop's main number, so each message
 * carries the main WhatsApp and phone numbers too.
 */
export type ShopNumbers = { phone: string; whatsapp: string };

const digits = (s: string) => s.replace(/\D/g, "");
/** 919495902904 → +91 94959 02904 */
const pretty = (d: string) => (d.length === 12 && d.startsWith("91") ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : d ? `+${d}` : "");
/** Phone as typed in settings, or with 91 added for a bare 10-digit number. */
const withCountry = (d: string) => (d.length === 10 ? `91${d}` : d);

export function shopContactLine(n: ShopNumbers): string {
  const wa = withCountry(digits(n.whatsapp));
  const phone = withCountry(digits(n.phone));
  if (!wa && !phone) return "";
  if (wa && (!phone || phone === wa)) return `📞 KING DAY Call / WhatsApp: ${pretty(wa)}\nwa.me/${wa}`;
  if (!wa) return `📞 KING DAY Call: ${pretty(phone)}`;
  return `📞 KING DAY Call: ${pretty(phone)}\n💬 WhatsApp: wa.me/${wa}`;
}

/** Adds the contact line under a message, unless the message already gives the number. */
export function withShopContact(text: string, n: ShopNumbers, max = 4096): string {
  const line = shopContactLine(n);
  if (!line) return text;
  const t = digits(text);
  const wa = digits(n.whatsapp).slice(-10);
  const phone = digits(n.phone).slice(-10);
  if ((wa && t.includes(wa)) || (phone && t.includes(phone))) return text;
  const out = `${text.trimEnd()}\n\n${line}`;
  return out.length > max ? text : out;
}
