"use server";

import { createHmac, randomInt } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { formatMobile, mobileLoginEmail, normalizeMobile } from "@/features/customer/mobile";
import { sendOtpTemplate, sendText } from "@/lib/whatsapp-cloud";

/**
 * WhatsApp OTP login (0072). Code: 6 digits, 10 minutes, 5 tries, max 3 codes per 15 minutes per number.
 * New numbers create their account here (name + password, after the code is verified);
 * afterwards they can sign in with the password or a WhatsApp code.
 */
const hash = (mobile: string, code: string) => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "kd-otp").update(`${mobile}:${code}`).digest("hex");
type R = { ok: true; needName?: boolean } | { ok: false; error: string };

async function template(): Promise<string> {
  const { data } = await createAdminClient().from("store_settings").select("value").eq("key", "auth.otp_template").maybeSingle();
  const v = (data as { value?: unknown } | null)?.value;
  return typeof v === "string" ? v.trim() : "";
}

export async function otpEnabledAction(): Promise<boolean> {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && (await template()));
}

export async function requestOtpAction(input: string): Promise<R> {
  const mobile = normalizeMobile(input);
  if (!mobile) return { ok: false, error: "Enter a valid mobile number." };
  const name = await template();
  if (!name || !process.env.WHATSAPP_TOKEN) return { ok: false, error: "WhatsApp OTP is not available right now. Please use your password." };
  const admin = createAdminClient();
  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const { count } = await admin.from("login_otps").select("id", { count: "exact", head: true }).eq("mobile", mobile).gte("created_at", since);
  if ((count ?? 0) >= 3) return { ok: false, error: "Too many codes. Please wait 15 minutes and try again." };
  const code = String(randomInt(100000, 1000000));
  const { error } = await admin.from("login_otps").insert({ mobile, code_hash: hash(mobile, code), expires_at: new Date(Date.now() + 10 * 60_000).toISOString() });
  if (error) return { ok: false, error: "Couldn't send the code. Please try again." };
  const to = mobile.replace(/\D/g, "");
  const r = await sendOtpTemplate(to, name, "en", code);
  if (!r.ok) {
    const t = await sendText(to, `${code} is your KING DAY login code. It expires in 10 minutes. Don't share it.`);
    if (!t.ok) return { ok: false, error: "Couldn't send the WhatsApp code. Check the number has WhatsApp, or use your password." };
  }
  return { ok: true };
}

export async function verifyOtpAction(input: { mobile: string; code: string; name?: string; password?: string }): Promise<R> {
  const mobile = normalizeMobile(input.mobile);
  const code = input.code.replace(/\D/g, "");
  if (!mobile || code.length !== 6) return { ok: false, error: "Enter the 6-digit code." };
  const admin = createAdminClient();
  const { data } = await admin.from("login_otps").select("id, code_hash, attempts, expires_at").eq("mobile", mobile).eq("used", false).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const otp = data as { id: string; code_hash: string; attempts: number; expires_at: string } | null;
  if (!otp || new Date(otp.expires_at) < new Date() || otp.attempts >= 5) return { ok: false, error: "This code has expired. Please request a new one." };
  if (otp.code_hash !== hash(mobile, code)) {
    await admin.from("login_otps").update({ attempts: otp.attempts + 1 }).eq("id", otp.id);
    return { ok: false, error: "Wrong code. Please check and try again." };
  }

  // Find the account for this mobile, or create one (name asked once).
  const { data: prof } = await admin.from("profiles").select("id").eq("mobile_e164", mobile).maybeSingle();
  let email: string | null = null;
  if (prof) {
    // Staff / admin accounts keep password login only.
    const { count: team } = await admin.from("user_roles").select("user_id", { count: "exact", head: true }).eq("user_id", (prof as { id: string }).id).neq("role", "customer");
    if ((team ?? 0) > 0) return { ok: false, error: "Staff accounts sign in with a password." };
    const { data: u } = await admin.auth.admin.getUserById((prof as { id: string }).id);
    email = u.user?.email ?? null;
  } else {
    const name = (input.name ?? "").trim();
    const password = input.password ?? "";
    if (name.length < 2 || password.length < 8) return { ok: true, needName: true };
    email = mobileLoginEmail(mobile);
    const { data: created, error } = await admin.auth.admin.createUser({ email, email_confirm: true, password: password.slice(0, 72), user_metadata: { full_name: name.slice(0, 120) } });
    if (error || !created.user) return { ok: false, error: "Couldn't create your account. Please try again." };
    await admin.from("profiles").update({ full_name: name.slice(0, 120), phone: formatMobile(mobile) }).eq("id", created.user.id);
  }
  if (!email) return { ok: false, error: "Couldn't sign you in. Please use your password." };

  await admin.from("login_otps").update({ used: true }).eq("id", otp.id);
  const { data: link, error: linkErr } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (linkErr || !link.properties?.hashed_token) return { ok: false, error: "Couldn't sign you in. Please try again." };
  const supabase = await createClient();
  const { error: vErr } = await supabase.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "email" });
  if (vErr) return { ok: false, error: "Couldn't sign you in. Please try again." };
  return { ok: true };
}
