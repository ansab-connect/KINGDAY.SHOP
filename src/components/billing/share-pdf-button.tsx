"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Share2 } from "lucide-react";

const load = () => Promise.all([import("html2canvas-pro"), import("jspdf")]);

/** Makes an A4 PDF file of the bill on the page ([data-paper]), always on one page with full prices. */
async function makePdf(fileName: string): Promise<File> {
  const paper = document.querySelector<HTMLElement>("[data-paper]");
  if (!paper) throw new Error("no bill");
  const [{ default: html2canvas }, { jsPDF }] = await load();
  await document.fonts.ready;
  const canvas = await html2canvas(paper, {
    scale: 2.5,
    backgroundColor: "#ffffff",
    logging: false,
    // Lay the bill out as on a computer, whatever the phone's screen width.
    windowWidth: 1100,
    onclone: (_doc, el) => {
      el.style.setProperty("zoom", "1", "important");
      el.style.setProperty("box-shadow", "none", "important");
      el.style.setProperty("border", "0", "important");
      el.style.setProperty("border-radius", "0", "important");
      el.style.setProperty("min-height", "0", "important");
    },
  });
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const [w, h] = [210, 297];
  const k = Math.min(w / canvas.width, h / canvas.height);
  pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", (w - canvas.width * k) / 2, 0, canvas.width * k, canvas.height * k);
  return new File([pdf.output("blob")], `${fileName.replace(/[^\w-]+/g, "-")}.pdf`, { type: "application/pdf" });
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Phones: opens the share sheet with the bill as a PDF file (WhatsApp, Gmail, printer…).
 * Browsers that can't share files download the PDF instead.
 */
export function SharePdfButton({ fileName }: { fileName: string }) {
  const [state, setState] = useState<"idle" | "busy" | "ready" | "error">("idle");
  const file = useRef<File | null>(null);

  // Fetch the PDF tools early so the share sheet opens quickly after the tap.
  useEffect(() => {
    const t = setTimeout(() => void load().catch(() => {}), 1200);
    return () => clearTimeout(t);
  }, []);

  async function send() {
    setState("busy");
    try {
      const f = file.current ?? (await makePdf(fileName));
      file.current = f;
      if (!navigator.canShare?.({ files: [f] })) {
        download(f);
      } else {
        try {
          await navigator.share({ files: [f], title: fileName });
        } catch (e) {
          // Slow phones: the browser wants a fresh tap once the PDF is ready.
          if ((e as Error).name === "NotAllowedError") return setState("ready");
          if ((e as Error).name !== "AbortError") download(f);
        }
      }
      file.current = null;
      setState("idle");
    } catch {
      file.current = null;
      setState("error");
    }
  }

  return (
    <button type="button" onClick={send} disabled={state === "busy"} className="no-print inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#4B0082] px-3 text-sm font-semibold text-white disabled:opacity-60 print:hidden">
      {state === "busy" ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Share2 aria-hidden className="size-4" />}
      {state === "busy" ? "Making PDF…" : state === "ready" ? "PDF ready: tap to share" : state === "error" ? "Couldn't make PDF. Try again" : "Share PDF"}
    </button>
  );
}
