/**
 * Cheap checks that run BEFORE any AI call (no tokens spent): language, opt-out / opt-in,
 * "talk to a person", greetings and duplicate messages.
 */

export type Lang = "en" | "ml" | "manglish";

const MALAYALAM = /[ഀ-ൿ]/;
// Common Manglish (Malayalam typed in English letters) words.
const MANGLISH_WORDS = new Set([
  "undo", "undu", "undo", "aanu", "ano", "aano", "enthu", "enth", "entha", "enthanu", "ethra", "etra", "evide", "evideya",
  "venam", "venda", "vendi", "kittumo", "kittum", "kitto", "cheyyamo", "cheyyumo", "parayamo", "parayo", "ningal", "njan",
  "enikku", "enik", "ente", "kodukkumo", "tharumo", "tharo", "illa", "ille", "alle", "sheri", "shari", "mathi", "kollam",
  "vila", "rate", "kurachu", "kurakkumo", "ethre", "paisa", "kunju", "kunjinu", "monu", "molku", "makan", "makal", "vayas",
  "vayassu", "nokkam", "nokkatte", "pinne", "ippo", "ippol", "nale", "innu", "varum", "varumo", "ethum", "ethumo", "delivery aano",
  "chettan", "chechi", "ikka", "itha", "kaanam", "kanikkamo", "photo ayakkamo", "ayakkamo", "ayakku", "onnu", "randu",
]);

export function detectLanguage(text: string | null | undefined, fallback: Lang = "en"): Lang {
  const t = (text ?? "").trim();
  if (!t) return fallback;
  if (MALAYALAM.test(t)) return "ml";
  const words = t.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  if (!words.length) return fallback;
  const hits = words.filter((w) => MANGLISH_WORDS.has(w)).length;
  if (hits >= 2 || (hits >= 1 && words.length <= 4)) return "manglish";
  return "en";
}

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();

export function isOptOut(text: string | null | undefined): boolean {
  const t = norm(text ?? "");
  return /^(stop|unsubscribe|stop messages|stop all|opt out|optout|no more messages|venda|message venda|ayakkanda)$/.test(t);
}

export function isOptIn(text: string | null | undefined): boolean {
  const t = norm(text ?? "");
  return /^(start|subscribe|opt in|optin|resume)$/.test(t);
}

/** The customer asks for a person (English, Manglish, Malayalam). */
export function wantsHuman(text: string | null | undefined): boolean {
  const t = norm(text ?? "");
  if (!t) return false;
  return (
    /\b(talk|speak|connect|chat)\b.*\b(human|person|staff|agent|someone|team|owner|manager)\b/.test(t) ||
    /\b(human|real person|customer care|call me|call back|callback|please call|need a call)\b/.test(t) ||
    /\b(ningalude )?(aale|aalu|staff ine|owner ne)\b.*\b(venam|tharo|connect)\b/.test(t) ||
    /\bvilikkamo|vilikku|onnu vilikk|call cheyyamo|call tharo\b/.test(t) ||
    /ആളെ|വിളിക്കാമോ|വിളിക്കൂ|സ്റ്റാഫ്/.test(text ?? "")
  );
}

/** A message that needs no AI: "hi", "hello", "ok", emoji-only, thanks. */
export function smallTalk(text: string | null | undefined): "greeting" | "thanks" | "ack" | null {
  const t = norm(text ?? "");
  if (!t) return (text ?? "").trim() ? "ack" : null; // emoji / sticker only
  if (/^(hi+|hello+|hey+|hai+|helo+|good (morning|evening|afternoon)|namaskaram|assalamu alaikum|salam|hlo+)( there| king ?day)?$/.test(t)) return "greeting";
  if (/^(thanks?|thank you|thank u|thx|tnx|ok thanks?|nanni|ശരി|നന്ദി)( so much| very much)?$/.test(t)) return "thanks";
  if (/^(ok+|okay|k|fine|sheri|shari|seri|done|👍)$/.test(t)) return "ack";
  return null;
}

/** Same text repeated within a few minutes (customer double-sending). */
export function isRepeat(text: string | null, previous: { text: string | null; at: number }[], now = Date.now(), windowMs = 5 * 60_000): boolean {
  const t = norm(text ?? "");
  if (!t) return false;
  return previous.some((p) => now - p.at < windowMs && norm(p.text ?? "") === t);
}

/**
 * Pre-filled texts from Facebook/Instagram ads and "click to WhatsApp" buttons are in English
 * even when the customer prefers Malayalam, so they must not decide the reply language.
 */
const PREFILLED = [
  /can i get more (info|information|details)/, /i('m| am) interested/, /i want to know more/, /tell me more/, /more info(rmation)? (on|about)/,
  /is this (still )?available/, /i('d| would) like to know/, /hello! ?can i/, /what('s| is) the price/, /price please/, /send (me )?details/,
  /i saw (your|this) (ad|post|reel)/, /from (facebook|instagram|website)/, /chat with (us|you)/,
];

/** English that says nothing about the customer's language: greetings, ad texts, 1–3 word asks. */
export function isWeakEnglish(text: string | null | undefined): boolean {
  const t = norm(text ?? "");
  if (!t) return true;
  if (MALAYALAM.test(text ?? "")) return false;
  if (smallTalk(text) || PREFILLED.some((re) => re.test(t))) return true;
  return t.split(" ").length <= 3;
}

/**
 * The reply language, without ever asking the customer:
 *   Malayalam script → ml; Manglish → manglish; a real English sentence → en.
 *   Ad texts / "hi" / one-word asks keep the language already learned for this customer,
 *   and a new Indian (+91) customer starts in Malayalam.
 */
export function pickLanguage(text: string | null | undefined, opts: { known: Lang | null; waId: string }): Lang {
  const detected = detectLanguage(text, "en");
  if (detected !== "en") return detected;
  if (!isWeakEnglish(text)) return "en";
  if (opts.known) return opts.known;
  return opts.waId.startsWith("91") ? "ml" : "en";
}

/** The language this customer really writes in, from earlier messages (null when unknown). */
export function knownLanguage(previous: (string | null)[]): Lang | null {
  for (let i = previous.length - 1; i >= 0; i--) {
    const t = previous[i];
    if (!t) continue;
    const d = detectLanguage(t, "en");
    if (d !== "en") return d;
    if (!isWeakEnglish(t)) return "en";
  }
  return null;
}

/** The language KING DAY replies in: Manglish customers get Malayalam script; English stays English. */
export function replyLang(lang: Lang | null | undefined): Lang {
  return lang === "en" ? "en" : "ml";
}
