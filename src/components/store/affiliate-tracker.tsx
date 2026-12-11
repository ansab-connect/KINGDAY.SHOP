"use client";

import { useEffect } from "react";

const KEY = "kd_ref";
const DAYS = 30;

/**
 * Affiliate links: any page + ?ref=CODE. The code is kept on this device for 30 days and tied
 * to the customer's account once they are signed in (so their orders earn the affiliate a commission).
 */
export function AffiliateTracker() {
  useEffect(() => {
    try {
      const fromUrl = new URLSearchParams(window.location.search).get("ref")?.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { code: string; at: number } | null;
      const code = fromUrl || (saved && Date.now() - saved.at < DAYS * 86400_000 ? saved.code : null);
      if (!code) return;
      if (fromUrl) {
        localStorage.setItem(KEY, JSON.stringify({ code: fromUrl, at: Date.now() }));
        // Also a cookie, so checkout (incl. guest checkout) can tie the order to the partner.
        document.cookie = `${KEY}=${fromUrl}; path=/; max-age=${DAYS * 86400}; samesite=lax`;
      }
      void (async () => {
        // Loaded only when there is a referral code: keeps the Supabase client (~70 KB) off normal page loads.
        const supabase = (await import("@/lib/supabase/client")).createClient();
        const { data } = await supabase.auth.getSession();
        const signedIn = Boolean(data.session);
        // One call per visit: a click when the link is opened, a link-to-account once signed in.
        const flag = `${KEY}:${code}:${signedIn ? "u" : "a"}`;
        if (!fromUrl && sessionStorage.getItem(flag)) return;
        if (!fromUrl && !signedIn) return;
        sessionStorage.setItem(flag, "1");
        await supabase.rpc("affiliate_track", { p_code: code, p_click: Boolean(fromUrl) });
      })();
    } catch {}
  }, []);
  return null;
}
