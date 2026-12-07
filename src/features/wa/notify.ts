import "server-only";
import { buildLeadReportParams, type LeadReport } from "@/features/wa/report";
import type { AiSettings } from "@/features/wa/settings";
import { contactByWaId, inServiceWindow, log, type Admin } from "@/features/wa/store";
import { sendTemplate, sendText } from "@/lib/whatsapp-cloud";

/**
 * Sends a lead report from the AI number to the KING DAY main business number.
 * WhatsApp rule: free text only within 24 h after the main number last messaged the AI
 * number; otherwise an approved template is required (set its name in Main Number Notifications).
 */
export async function deliverToMainNumber(
  admin: Admin,
  s: AiSettings,
  report: LeadReport,
  text: string,
): Promise<{ ok: true; via: "text" | "template" } | { ok: false; error: string }> {
  const to = s.main_number.number;
  const main = await contactByWaId(admin, to);
  if (main && inServiceWindow(main)) {
    const r = await sendText(to, text);
    if (r.ok) return { ok: true, via: "text" };
    if (!s.main_number.template) {
      await log(admin, "error", "report", `Lead report to main number failed: ${r.error}`);
      return { ok: false, error: r.error };
    }
  }
  if (s.main_number.template) {
    const r = await sendTemplate(to, s.main_number.template, s.main_number.template_language || "en", buildLeadReportParams(report));
    if (r.ok) return { ok: true, via: "template" };
    await log(admin, "error", "report", `Lead report template failed: ${r.error}`);
    return { ok: false, error: r.error };
  }
  const error = "Main number hasn't messaged the AI number in the last 24 h and no approved report template is set. Held: it is sent automatically when the main number next messages the AI number.";
  await log(admin, "warn", "report", error);
  return { ok: false, error };
}
