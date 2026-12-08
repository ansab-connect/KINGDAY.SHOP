"use client";

import { useRef, useState } from "react";
import { Mic, Send, Square, Trash2 } from "lucide-react";
import { sendVoiceNoteAction } from "@/features/wa/actions";
import { btnCls, btnOutline, Spin, useAction } from "@/components/admin/wa/ui";

const MAX_SECONDS = 120;

/** Any browser recording (WebM, MP4, OGG) → mono 44.1 kHz MP3, which WhatsApp accepts. Runs only in the browser. */
async function toMp3(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  const audio = await ctx.decodeAudioData(await blob.arrayBuffer());
  await ctx.close();
  const rate = 44100;
  const off = new OfflineAudioContext(1, Math.ceil(audio.duration * rate), rate);
  const src = off.createBufferSource();
  src.buffer = audio;
  src.connect(off.destination);
  src.start();
  const pcm = (await off.startRendering()).getChannelData(0);
  const ints = new Int16Array(pcm.length);
  for (let i = 0; i < pcm.length; i++) ints[i] = Math.max(-1, Math.min(1, pcm[i])) * 0x7fff;
  const { Mp3Encoder } = await import("@breezystack/lamejs");
  const enc = new Mp3Encoder(1, rate, 32); // voice: 2 min ≈ 0.5 MB, under the 1 MB upload limit
  const parts: Uint8Array[] = [];
  for (let i = 0; i < ints.length; i += 1152) parts.push(enc.encodeBuffer(ints.subarray(i, i + 1152)));
  parts.push(enc.flush());
  return new Blob(parts as BlobPart[], { type: "audio/mpeg" });
}

/** Mic button for the Inbox: record → listen → send as a WhatsApp voice message. */
export function VoiceRecorder({ contactId, disabled, compact, onSent }: { contactId: string; disabled?: boolean; compact?: boolean; onSent?: () => void }) {
  const [state, setState] = useState<"idle" | "rec" | "ready">("idle");
  const [secs, setSecs] = useState(0);
  const [clip, setClip] = useState<{ blob: Blob; url: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const { pending, msg, run } = useAction();

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    rec.current?.stop();
  };
  const start = async () => {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        try {
          const raw = new Blob(chunks, { type: r.mimeType });
          // Every recording becomes MP3. iPhone Safari records MP4 that WhatsApp accepts at
          // upload but then rejects ("Media upload error"), so it is converted too. Only if
          // conversion fails does an OGG recording (Firefox) go as it is.
          const blob = await toMp3(raw).catch((e: unknown) => {
            if (/ogg/.test(r.mimeType)) return raw;
            throw e;
          });
          setClip({ blob, url: URL.createObjectURL(blob) });
          setState("ready");
        } catch {
          setErr("Couldn't prepare the recording. Please try again.");
          setState("idle");
        }
      };
      rec.current = r;
      r.start();
      setSecs(0);
      setState("rec");
      timer.current = setInterval(() => setSecs((s) => (s + 1 >= MAX_SECONDS ? (stop(), s + 1) : s + 1)), 1000);
    } catch {
      setErr("Microphone not allowed. Allow the mic in the browser and try again.");
    }
  };
  const discard = () => {
    if (clip) URL.revokeObjectURL(clip.url);
    setClip(null);
    setState("idle");
  };

  return (
    <div className={compact ? "flex shrink-0 flex-col items-end gap-1" : "flex flex-col gap-2"}>
      <div className={compact ? "flex items-center gap-2" : "flex flex-wrap items-center gap-2"}>
        {state === "idle" ? (
          compact ? (
            <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full bg-[#00a884] text-white shadow hover:bg-[#008f72] disabled:opacity-50" disabled={disabled} onClick={start} aria-label="Record voice note">
              <Mic className="size-5" />
            </button>
          ) : (
            <button type="button" className={btnOutline} disabled={disabled} onClick={start}><Mic className="size-4" /> Record voice</button>
          )
        ) : null}
        {state === "rec" ? (
          <button type="button" className={compact ? "flex h-11 shrink-0 items-center gap-2 rounded-full bg-danger px-4 text-sm font-semibold text-white shadow" : btnCls} onClick={stop} aria-label="Stop recording">
            {compact ? <span className="size-2 animate-pulse rounded-full bg-white" /> : null}
            <Square className="size-4" /> Stop · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
          </button>
        ) : null}
        {state === "ready" && clip ? (
          <>
            <audio controls src={clip.url} className={compact ? "h-10 max-w-48" : "h-10"} />
            <button
              type="button"
              className={btnCls}
              disabled={pending}
              onClick={() => {
                const fd = new FormData();
                fd.set("file", new File([clip.blob], clip.blob.type === "audio/mpeg" ? "voice.mp3" : "voice", { type: clip.blob.type }));
                run(() => sendVoiceNoteAction(contactId, fd), "Voice note sent.", (r) => {
                  if (r.ok) {
                    discard();
                    onSent?.();
                  }
                });
              }}
            >
              <Spin on={pending} /> <Send className="size-4" /> Send voice
            </button>
            <button type="button" className={btnOutline} onClick={discard} aria-label="Delete recording"><Trash2 className="size-4" /></button>
          </>
        ) : null}
      </div>
      {err ? <p className="text-xs text-danger">{err}</p> : null}
      {msg && !msg.ok ? <p className="text-xs text-danger">{msg.text}</p> : null}
      {msg?.ok ? <p className="text-xs text-success">{msg.text}</p> : null}
    </div>
  );
}
