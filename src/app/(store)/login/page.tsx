import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthCard } from "@/components/auth/auth-card";
import { WhatsAppOtpLogin } from "@/components/auth/whatsapp-otp-login";
import { otpEnabledAction } from "@/features/auth/otp-actions";
import { QuickAccount, WhatsAppOrderHelp } from "@/components/store/quick-account";
import { getCurrentUser, safeNextPath } from "@/features/auth/session";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const params = await searchParams;
  const next = safeNextPath(typeof params.next === "string" ? params.next : undefined, "/launch");
  const linkError = params.error === "link";
  const fromCheckout = next.startsWith("/checkout");
  // Already signed in (e.g. just created the account): one tap to carry on, no second sign-in.
  const [me, otp] = await Promise.all([getCurrentUser(), otpEnabledAction()]);
  if (me) {
    return (
      <div className="flex flex-col gap-3 text-center">
        <p className="text-sm text-muted-foreground">You&apos;re signed in{me.fullName ? <> as <b className="text-deep">{me.fullName}</b></> : null}.</p>
        <Link href={next === "/launch" ? "/" : next} className="inline-flex h-12 items-center justify-center rounded-xl bg-royal px-6 text-base font-bold text-white hover:bg-royal-800">
          Continue
        </Link>
      </div>
    );
  }
  return (
    <>
      {linkError ? (
        <p role="alert" className="mb-5 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">
          That link is invalid or has expired. Please sign in or request a new link.
        </p>
      ) : null}
      {fromCheckout ? (
        <div className="mb-4 rounded-xl bg-success-soft px-4 py-3 text-sm text-deep">
          <p className="font-semibold text-success">One quick step, then your order</p>
          <p className="mt-0.5 text-muted-foreground">New here? Just your name, mobile number and a password. Next: your address, then pay online (extra discount) or choose Cash on Delivery.</p>
        </div>
      ) : null}
      {otp ? (
        <>
          <WhatsAppOtpLogin next={next} />
          <p className="my-3 text-center text-xs font-medium text-muted-foreground">or use a password</p>
        </>
      ) : null}
      {/* Buy now / checkout traffic is mostly first-time buyers (ads): open on New customer. */}
      <QuickAccount next={next} initialTab={fromCheckout ? "new" : "returning"} />
      {fromCheckout ? <WhatsAppOrderHelp /> : null}
    </>
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthCard
      title="Sign in or create an account"
      description="Use your mobile number. New here? Tap New customer, it takes 20 seconds."
    >
      <Suspense fallback={<div className="h-64" />}>
        <LoginForm searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}
