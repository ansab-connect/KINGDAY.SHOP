"use client";

import { useState, useTransition } from "react";
import { Loader2, MessageCircle } from "lucide-react";
import { requestOtpAction, verifyOtpAction } from "@/features/auth/otp-actions";

const input = "h-12 w-full rounded-xl border px-4 text-base outline-none focus:border-royal-300 focus:ring-3 focus:ring-royal-100";

/** Login / sign up with a WhatsApp code: mobile → code (→ name, first time only). */
export function WhatsAppOtpLogin({ next }: { next: string }) {
  const [step, setStep] = useState<"mobile" | "code" | "name">("mobile");
  const [mobile, setMobile] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const send = () =>
    start(async () => {
      setError(null);
      const r = await requestOtpAction(mobile);
      if (!r.ok) setError(r.error);
      else setStep("code");
    });
  const verify = () =>
    start(async () => {
      setError(null);
      const r = await verifyOtpAction({ mobile, code, ...(step === "name" ? { name, password } : {}) });
      if (!r.ok) return setError(r.error);
      if (r.needName) return setStep("name");
      window.location.assign(next === "/launch" ? "/" : next);
    });

  return (
    <div className="flex flex-col gap-3 rounded-2xl border-2 border-[#25D366]/40 bg-[#25D366]/5 p-5">
      <p className="flex items-center gap-2 font-heading text-base font-semibold text-deep">
        <MessageCircle aria-hidden className="size-5 text-[#25D366]" /> Login or sign up with WhatsApp code
      </p>
      {step === "mobile" ? (
        <>
          <input value={mobile} onChange={(e) => setMobile(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" placeholder="Mobile number" aria-label="Mobile number" className={input} />
          <button type="button" disabled={pending || mobile.replace(/\D/g, "").length < 10} onClick={send} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] text-base font-bold text-white disabled:opacity-60">
            {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null} Send code on WhatsApp
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Code sent to WhatsApp {mobile}.{" "}
            <button type="button" onClick={() => { setStep("mobile"); setCode(""); }} className="font-semibold text-royal underline">Change</button>
          </p>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" aria-label="Code" className={`${input} text-center text-xl tracking-[0.4em]`} />
          {step === "name" ? (
            <>
              <p className="text-sm font-semibold text-deep">New here? Create your account</p>
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Your full name" aria-label="Full name" className={input} />
              <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="new-password" placeholder="Create a password (8+ characters)" aria-label="Create a password" className={input} />
              <p className="text-xs text-muted-foreground">Next time, sign in with this password or a WhatsApp code.</p>
            </>
          ) : null}
          <button type="button" disabled={pending || code.length !== 6 || (step === "name" && (name.trim().length < 2 || password.length < 8))} onClick={verify} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-royal text-base font-bold text-white disabled:opacity-60">
            {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null} {step === "name" ? "Create account & continue" : "Verify & continue"}
          </button>
          <button type="button" disabled={pending} onClick={send} className="text-sm font-medium text-royal hover:underline">Resend code</button>
        </>
      )}
      {error ? <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p> : null}
    </div>
  );
}
