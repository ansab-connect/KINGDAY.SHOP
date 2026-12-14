import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { contactByWaId, inServiceWindow } from "@/features/wa/store";
import { sendTemplate, sendText } from "@/lib/whatsapp-cloud";

/**
 * WhatsApp alerts through the store's official WhatsApp Cloud API (light: one API call per number,
 * run after the response). Free text works only within 24 h after that number last messaged the store
 * number; otherwise the approved template from Settings is used (Meta charges a small fee), or it is skipped.
 */
const on = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
const digits = (n: string) => {
  const d = n.replace(/\D/g, "");
  return d.length === 10 ? `91${d}` : d;
};

async function settings() {
  const { data } = await createAdminClient().from("store_settings").select("key, value").in("key", ["alerts.whatsapp_numbers", "alerts.whatsapp_template"]);
  const v = new Map(((data ?? []) as { key: string; value: unknown }[]).map((r) => [r.key, typeof r.value === "string" ? r.value : ""]));
  return {
    numbers: (v.get("alerts.whatsapp_numbers") ?? "").split(/[,\s]+/).map(digits).filter((n) => n.length >= 11),
    template: (v.get("alerts.whatsapp_template") ?? "").trim(),
  };
}

async function sendOne(to: string, text: string, template: string) {
  const admin = createAdminClient();
  const c = await contactByWaId(admin, to).catch(() => null);
  if (c && inServiceWindow(c)) {
    const r = await sendText(to, text.slice(0, 4000));
    if (r.ok) return;
  }
  if (template) {
    const r = await sendTemplate(to, template, "en", [text.replace(/\s*\n+\s*/g, " · ").slice(0, 1000)]);
    if (!r.ok) console.error("whatsapp alert template failed", to.slice(-4), r.error);
  }
}

/** New order / service: to every number in Settings → WhatsApp alert numbers. */
export async function whatsappTeamAlert(text: string) {
  if (!on()) return;
  try {
    const s = await settings();
    await Promise.all(s.numbers.map((n) => sendOne(n, text, s.template).catch((e) => console.error("whatsapp alert failed", e))));
  } catch (e) {
    console.error("whatsapp alert failed", e);
  }
}

/** Job assigned: to the technician's own mobile (from their profile). */
export async function whatsappStaffAlert(staffId: string, text: string) {
  if (!on()) return;
  try {
    const { data } = await createAdminClient().from("profiles").select("phone, mobile_e164").eq("id", staffId).maybeSingle();
    const p = data as { phone: string | null; mobile_e164: string | null } | null;
    const to = digits(p?.mobile_e164 ?? p?.phone ?? "");
    if (to.length < 11) return;
    const s = await settings();
    await sendOne(to, text, s.template);
  } catch (e) {
    console.error("whatsapp staff alert failed", e);
  }
}

/** One message to any mobile number (e.g. a customer). */
export async function whatsappToNumber(mobile: string, text: string) {
  if (!on()) return;
  const to = digits(mobile);
  if (to.length < 11) return;
  try {
    const s = await settings();
    await sendOne(to, text, s.template);
  } catch (e) {
    console.error("whatsapp message failed", e);
  }
}
