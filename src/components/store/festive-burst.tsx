"use client";

import { useEffect } from "react";

/** Buttons that celebrate when clicked: quick "Add", "Add to cart" and "Buy now". */
const MATCH = 'button[aria-label$=" to cart"], button:has(> .lucide-shopping-bag), button:has(> .lucide-zap)';

/**
 * Festive burst: while a festival decoration is live, clicking an add-to-cart button sends a
 * few themed sparks out of it (pure CSS animation, removed after a second). Rendered only by
 * a decoration pack, so STANDARD never loads it.
 */
export function FestiveBurst({ glyphs }: { glyphs: string[] }) {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const onClick = (e: MouseEvent) => {
      const btn = (e.target as Element | null)?.closest?.(MATCH);
      if (!btn || (btn as HTMLButtonElement).disabled) return;
      const r = btn.getBoundingClientRect();
      const x = e.clientX || r.left + r.width / 2;
      const y = e.clientY || r.top + r.height / 2;
      for (let i = 0; i < 9; i++) {
        const s = document.createElement("span");
        const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5;
        const d = 34 + Math.random() * 30;
        s.className = "kd-spark";
        s.textContent = glyphs[i % glyphs.length];
        s.style.cssText = `left:${x}px;top:${y}px;--tx:${Math.cos(a) * d}px;--ty:${Math.sin(a) * d - 18}px`;
        document.body.appendChild(s);
        setTimeout(() => s.remove(), 900);
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [glyphs]);
  return null;
}
