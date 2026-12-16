import { cacheLife } from "next/cache";
import { extractJson, geminiGenerate } from "@/lib/gemini";

/** True when text has letters outside basic Latin (e.g. Malayalam). */
export const needsEnglish = (v: string) => /[^\u0000-ɏ\s]/.test(v);

/**
 * Write address parts in English letters (couriers can't read Malayalam).
 * Cached per text; on any AI failure the original text is kept.
 */
export async function toEnglish(fields: Record<string, string>): Promise<Record<string, string>> {
  if (!Object.values(fields).some(needsEnglish)) return fields;
  return translate(JSON.stringify(fields));
}

async function translate(json: string): Promise<Record<string, string>> {
  "use cache";
  cacheLife("max");
  const fields = JSON.parse(json) as Record<string, string>;
  const res = await geminiGenerate({
    system:
      "You convert Indian (mostly Kerala, Malayalam) delivery address parts into English letters for a courier label. Transliterate names and place names (e.g. മങ്ങാട്ടുകോണം → Mangattukonam); translate common words (ടെമ്പിൾ/ക്ഷേത്രം → Temple, പി.ഒ → PO, ജംഗ്ഷൻ → Junction). Keep digits, house numbers and text already in English unchanged. Reply with JSON only: the same keys, values in English.",
    messages: [{ role: "user", text: json }],
    json: true,
    fast: true,
    maxTokens: 1024,
    timeoutMs: 20000,
  });
  if (!res.ok) return fields;
  const out = extractJson(res.text) as Record<string, unknown> | null;
  if (!out || typeof out !== "object") return fields;
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) {
    const t = typeof out[k] === "string" ? (out[k] as string).trim() : "";
    result[k] = t && !needsEnglish(t) ? t.slice(0, 400) : v;
  }
  return result;
}
