import { formatPaise } from "@/lib/format";
import type { Lang } from "@/features/wa/rules";

/**
 * WhatsApp AI orders for small items: buy intent → ask name/address → UPI QR → screenshot → staff verify.
 * Pure helpers here (tested); the agent does the sending.
 */

export type WaOrder = {
  id: string;
  order_number: string;
  contact_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  unit_price: number;
  shipping: number;
  total: number;
  customer_name: string | null;
  phone: string;
  address: string | null;
  pincode: string | null;
  status: "details" | "payment" | "verify" | "paid" | "cancelled";
  screenshot_media_id: string | null;
  staff_note: string | null;
  created_at: string;
};

const BUY = [
  /\b(buy|order|book|purchase|confirm|take it|i want this|i('| a)?ll take)\b/i,
  /\b(vaang|vang|medik|edukk|book cheyy|order cheyy|ayachu tharo|ayakkamo|venam|veno)\w*/i,
  /(വാങ്ങ|മേടിക്ക|ഓർഡർ|ബുക്ക്|എടുക്ക|വേണം|അയച്ചു തര)/,
];
export const isBuyIntent = (text: string) => BUY.some((r) => r.test(text));

const CANCEL = [/\b(cancel|venda|vendaa|don'?t want|no need)\b/i, /(വേണ്ട|ക്യാൻസൽ)/];
export const isCancel = (text: string) => CANCEL.some((r) => r.test(text));

const PAID = [/\b(paid|payment (done|sent|cheythu)|sent the money|ayachu|cheythu)\b/i, /(പേ ചെയ്തു|അയച്ചു)/];
export const saysPaid = (text: string) => PAID.some((r) => r.test(text));

/** Name + address + 6-digit pincode from one customer message. Null without a pincode. */
export function parseDetails(text: string, fallbackName: string | null): { name: string | null; address: string; pincode: string } | null {
  const pin = text.match(/\b([1-9]\d{2})\s?(\d{3})\b/);
  if (!pin) return null;
  const lines = text.split(/\n|,/).map((l) => l.trim()).filter(Boolean);
  const first = lines[0] ?? "";
  const looksName = first.length >= 2 && first.length <= 40 && !/\d/.test(first) && lines.length > 1;
  const name = (looksName ? first.replace(/^(name|peru|പേര്)\s*[:\-]?\s*/i, "") : null) || fallbackName;
  const address = (looksName ? lines.slice(1) : lines).join(", ").slice(0, 500);
  return { name: name ? name.slice(0, 60) : null, address, pincode: `${pin[1]}${pin[2]}` };
}

/** upi:// payment link (what the QR encodes). Amount in paise. */
export function upiLink(o: { upiId: string; payee: string; amount: number; ref: string }): string {
  const q = new URLSearchParams({ pa: o.upiId, pn: o.payee, am: (o.amount / 100).toFixed(2), cu: "INR", tn: `KING DAY ${o.ref}` });
  return `upi://pay?${q.toString().replace(/\+/g, "%20")}`;
}

const T = {
  en: {
    ask: (name: string, price: string) =>
      `Great choice! 😊 *${name}* – ${price}\n\nPlease send:\n1. Your name\n2. Full address with *pincode*\n\n(e.g. Anu, House name, Street, Town, 673001)`,
    again: "Please send your full address with the 6-digit *pincode* so I can book it.",
    pay: (o: WaOrder, upi: string) =>
      `✅ Order *${o.order_number}*\n${o.product_name} × ${o.quantity}\n${o.shipping ? `Delivery: ${formatPaise(o.shipping)}\n` : ""}*Total: ${formatPaise(o.total)}*\n\n📍 ${o.customer_name ?? ""}, ${o.address}\n\nScan the QR above with GPay / PhonePe / Paytm, or pay to UPI ID:\n*${upi}*\n\nAfter paying, please send the *payment screenshot* here.`,
    shot: "Please send the payment screenshot here 🙏",
    got: (n: string) => `Thank you! 🙏 Screenshot received for order *${n}*. Our team will check and confirm shortly.`,
    paid: (n: string) => `🎉 Payment confirmed for order *${n}*. We'll pack and ship it soon. Thank you for shopping with KING DAY! 👑`,
    cancelled: (n: string) => `Okay, order ${n} cancelled. Message us anytime 😊`,
  },
  ml: {
    ask: (name: string, price: string) =>
      `നല്ല ചോയ്‌സ്! 😊 *${name}* – ${price}\n\nഓർഡർ ചെയ്യാൻ ഇത് അയക്കൂ:\n1. പേര്\n2. മുഴുവൻ അഡ്രസ്സ് + *പിൻകോഡ്*\n\n(ഉദാ: Anu, വീട്ടുപേര്, സ്ഥലം, 673001)`,
    again: "ബുക്ക് ചെയ്യാൻ 6 അക്ക *പിൻകോഡ്* ഉള്ള മുഴുവൻ അഡ്രസ്സ് അയക്കാമോ?",
    pay: (o: WaOrder, upi: string) =>
      `✅ ഓർഡർ *${o.order_number}*\n${o.product_name} × ${o.quantity}\n${o.shipping ? `ഡെലിവറി: ${formatPaise(o.shipping)}\n` : ""}*ആകെ: ${formatPaise(o.total)}*\n\n📍 ${o.customer_name ?? ""}, ${o.address}\n\nമുകളിലെ QR GPay / PhonePe / Paytm-ൽ സ്കാൻ ചെയ്യൂ, അല്ലെങ്കിൽ ഈ UPI ID-ലേക്ക് പേ ചെയ്യൂ:\n*${upi}*\n\nപേ ചെയ്ത ശേഷം *സ്ക്രീൻഷോട്ട്* ഇവിടെ അയക്കൂ.`,
    shot: "പേയ്‌മെന്റ് സ്ക്രീൻഷോട്ട് ഇവിടെ അയക്കാമോ? 🙏",
    got: (n: string) => `നന്ദി! 🙏 ഓർഡർ *${n}*-ന്റെ സ്ക്രീൻഷോട്ട് കിട്ടി. ടീം ചെക്ക് ചെയ്ത് ഉടനെ കൺഫേം ചെയ്യും.`,
    paid: (n: string) => `🎉 ഓർഡർ *${n}*-ന്റെ പേയ്‌മെന്റ് കൺഫേം ആയി. ഉടനെ പാക്ക് ചെയ്ത് അയക്കും. KING DAY-യിൽ നിന്ന് വാങ്ങിയതിന് നന്ദി! 👑`,
    cancelled: (n: string) => `ശരി, ഓർഡർ ${n} ക്യാൻസൽ ചെയ്തു. എപ്പോൾ വേണമെങ്കിലും മെസ്സേജ് ചെയ്യൂ 😊`,
  },
  manglish: {
    ask: (name: string, price: string) =>
      `Nalla choice! 😊 *${name}* – ${price}\n\nOrder cheyyaan ithu ayakkoo:\n1. Peru\n2. Full address + *pincode*\n\n(eg: Anu, Veettuperu, Sthalam, 673001)`,
    again: "Book cheyyaan 6 digit *pincode* ulla full address ayakkaamo?",
    pay: (o: WaOrder, upi: string) =>
      `✅ Order *${o.order_number}*\n${o.product_name} × ${o.quantity}\n${o.shipping ? `Delivery: ${formatPaise(o.shipping)}\n` : ""}*Total: ${formatPaise(o.total)}*\n\n📍 ${o.customer_name ?? ""}, ${o.address}\n\nMukalile QR GPay / PhonePe / Paytm-il scan cheyyoo, allenkil ee UPI ID-lekku pay cheyyoo:\n*${upi}*\n\nPay cheytha shesham *screenshot* ivide ayakkoo.`,
    shot: "Payment screenshot ivide ayakkaamo? 🙏",
    got: (n: string) => `Thanks! 🙏 Order *${n}* screenshot kitti. Team check cheythu udane confirm cheyyum.`,
    paid: (n: string) => `🎉 Order *${n}* payment confirm aayi. Udane pack cheythu ayakkum. KING DAY-il ninnu vaangiyathinu thanks! 👑`,
    cancelled: (n: string) => `Sheri, order ${n} cancel cheythu. Eppo venelum message cheyyoo 😊`,
  },
} satisfies Record<Lang, unknown>;

export const orderText = (lang: Lang) => T[lang] ?? T.en;
