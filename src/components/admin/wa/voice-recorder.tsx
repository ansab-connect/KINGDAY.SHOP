"use client";

import { useRef, useState } from "react";
import { Mic, Send, Square, Trash2 } from "lucide-react";
import { sendVoiceNoteAction } from "@/features/wa/actions";
import { btnCls, btnOutline, Spin, useAction } from "@/components/admin/wa/ui";

const MAX_SECONDS = 120;

/** Browser recordings (WebM) → mono 44.1 kHz MP3, which WhatsApp accepts. Runs only in the browser. */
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
  const enc = new Mp3Encoder(1, rate, 64);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < ints.length; i += 1152) parts.push(enc.encodeBuffer(ints.subarray(i, i + 1152)));
  parts.push(enc.flush());
  return new Blob(parts as BlobPart[], { type: "audio/mpeg" });
}

/** Mic button for the Inbox: record → listen → send as a WhatsApp voice message. */
export function VoiceRecorder({ contactId, disabled }: { contactId: string; disabled?: boolean }) {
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
          // OGG/MP4 from Firefox/Safari go as they are; Chrome's WebM is converted to MP3.
          const blob = /ogg|mp4|mpeg|aac/.test(r.mimeType) ? raw : await toMp3(raw);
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
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {state === "idle" ? (
          <button type="button" className={btnOutline} disabled={disabled} onClick={start}><Mic className="size-4" /> Record voice</button>
        ) : null}
        {state === "rec" ? (
          <button type="button" className={btnCls} onClick={stop}>
            <Square className="size-4" /> Stop · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}
          </button>
        ) : null}
        {state === "ready" && clip ? (
          <>
            <audio controls src={clip.url} className="h-10" />
            <button
              type="button"
              className={btnCls}
              disabled={pending}
              onClick={() => {
                const fd = new FormData();
                fd.set("file", new File([clip.blob], clip.blob.type === "audio/mpeg" ? "voice.mp3" : "voice", { type: clip.blob.type }));
                run(() => sendVoiceNoteAction(contactId, fd), "Voice note sent.", (r) => r.ok && discard());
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
