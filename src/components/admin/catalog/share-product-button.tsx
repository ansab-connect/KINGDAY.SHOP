"use client";

import { useState } from "react";
import { Share2 } from "lucide-react";

/**
 * Shop "Share product": sends a walk-in customer a link that opens this product in shop
 * (counter) mode, so they order it on their own phone — no advance, shipping optional.
 */
export function ShareProductButton({ url, name }: { url: string; name: string }) {
  const [msg, setMsg] = useState("");
  const share = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const text = `${name} – KING DAY. Order here: ${url}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: name, text: `${name} – KING DAY`, url });
        return;
      }
    } catch {
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
    await navigator.clipboard?.writeText(url).then(() => setMsg("Link copied")).catch(() => undefined);
  };
  return (
    <button type="button" onClick={share} title="Share product link with a shop customer" className="inline-flex h-8 items-center gap-1 rounded-full border bg-white px-2.5 text-xs font-semibold text-royal hover:bg-royal-50">
      <Share2 aria-hidden className="size-3.5" /> {msg || "Share"}
    </button>
  );
}
