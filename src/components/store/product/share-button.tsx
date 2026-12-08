"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Link2, Share2 } from "lucide-react";
import { WhatsAppIcon } from "@/components/store/whatsapp-icon";

/**
 * "Share" on the product page. Phones open the system share sheet (Web Share API);
 * where that isn't available (most laptops), a small menu offers WhatsApp and Copy link.
 */
export function ShareButton({ name, url }: { name: string; url: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const text = `${name} at KING DAY`;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const share = async () => {
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: name, text, url });
        return;
      } catch (e) {
        // The shopper closed the share sheet: nothing else to do.
        if (e instanceof DOMException && e.name === "AbortError") return;
      }
    }
    setOpen((o) => !o);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt("Copy this link", url);
    }
    setCopied(true);
    setTimeout(() => {
      setCopied(false);
      setOpen(false);
    }, 1500);
  };

  const item = "flex h-11 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm font-medium text-deep hover:bg-muted";
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={share}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex h-9 items-center gap-1.5 rounded-full border bg-white px-3.5 text-sm font-semibold text-deep shadow-sm hover:bg-muted"
      >
        <Share2 aria-hidden className="size-4" /> Share
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 z-20 mt-2 w-52 rounded-xl border bg-white p-1.5 shadow-lg">
          <a
            role="menuitem"
            href={`https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className={item}
          >
            <WhatsAppIcon className="size-4 text-[#25D366]" /> WhatsApp
          </a>
          <button role="menuitem" type="button" onClick={copy} className={item}>
            {copied ? <Check aria-hidden className="size-4 text-success" /> : <Link2 aria-hidden className="size-4" />}
            {copied ? "Link copied" : "Copy link"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
