import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Official WhatsApp Business Cloud API (Meta Graph API). Server only.
 * Secrets come from environment variables, never from the database or the browser:
 *   WHATSAPP_TOKEN            permanent System User access token (whatsapp_business_messaging)
 *   WHATSAPP_PHONE_NUMBER_ID  the AI number's Phone Number ID (9846858479)
 *   WHATSAPP_APP_SECRET       Meta app secret: verifies X-Hub-Signature-256 on webhooks
 *   WHATSAPP_VERIFY_TOKEN     any random string, also typed into Meta's webhook settings
 *   WHATSAPP_GRAPH_VERSION    optional, default v23.0
 */

export const isWhatsAppConfigured = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
const version = () => process.env.WHATSAPP_GRAPH_VERSION || "v23.0";
const graph = (path: string) => `https://graph.facebook.com/${version()}/${path}`;

export type SendResult = { ok: true; id: string } | { ok: false; error: string; code?: number };

/** Digits only, Indian 10-digit numbers get 91 in front. Returns null when it can't be a phone. */
export function toWaId(phone: string | null | undefined): string | null {
  const d = String(phone ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (d.length === 10) return `91${d}`;
  if (d.length >= 11 && d.length <= 15) return d;
  return null;
}

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function verifySignature(rawBody: string, header: string | null, secret = process.env.WHATSAPP_APP_SECRET): boolean {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(`sha256=${createHmac("sha256", secret).update(rawBody, "utf8").digest("hex")}`);
  const given = Buffer.from(header);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function post(body: Record<string, unknown>): Promise<SendResult> {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return { ok: false, error: "WhatsApp is not configured" };
  try {
    const res = await fetch(graph(`${phoneId}/messages`), {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", ...body }),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (!res.ok || !json.messages?.[0]?.id) {
      return { ok: false, error: (json.error?.message ?? `HTTP ${res.status}`).slice(0, 300), code: json.error?.code };
    }
    return { ok: true, id: json.messages[0].id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 300) : "network error" };
  }
}

export function sendText(to: string, text: string, previewUrl = false): Promise<SendResult> {
  return post({ to, type: "text", text: { body: text.slice(0, 4096), preview_url: previewUrl } });
}

/** Image by public URL (product photos are public storage URLs). Caption max 1024 characters. */
export function sendImage(to: string, link: string, caption?: string): Promise<SendResult> {
  return post({ to, type: "image", image: { link, ...(caption ? { caption: caption.slice(0, 1024) } : {}) } });
}

/** Uploads a file to WhatsApp's media store (kept by Meta ~30 days; nothing stored on our side). */
export async function uploadMedia(data: Uint8Array, mime: string, filename: string): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return { ok: false, error: "WhatsApp is not configured" };
  try {
    const form = new FormData();
    form.set("messaging_product", "whatsapp");
    form.set("type", mime);
    form.set("file", new Blob([data as BlobPart], { type: mime }), filename);
    const res = await fetch(graph(`${phoneId}/media`), { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form, signal: AbortSignal.timeout(30_000), cache: "no-store" });
    const json = (await res.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
    return res.ok && json.id ? { ok: true, id: json.id } : { ok: false, error: (json.error?.message ?? `HTTP ${res.status}`).slice(0, 300) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 300) : "network error" };
  }
}

/** Audio already uploaded with uploadMedia. */
export function sendAudioId(to: string, mediaId: string): Promise<SendResult> {
  return post({ to, type: "audio", audio: { id: mediaId } });
}

export function sendAudio(to: string, link: string): Promise<SendResult> {
  return post({ to, type: "audio", audio: { link } });
}

/** Approved template (needed outside the 24-hour customer service window). */
export function sendTemplate(to: string, name: string, language: string, bodyParams: string[] = []): Promise<SendResult> {
  return post({
    to,
    type: "template",
    template: {
      name,
      language: { code: language },
      ...(bodyParams.length
        ? { components: [{ type: "body", parameters: bodyParams.map((t) => ({ type: "text", text: t.slice(0, 1000) || "-" })) }] }
        : {}),
    },
  });
}

/** Authentication (OTP) template: code in the body and on the "Copy code" button. */
export function sendOtpTemplate(to: string, name: string, language: string, code: string): Promise<SendResult> {
  return post({
    to,
    type: "template",
    template: {
      name,
      language: { code: language },
      components: [
        { type: "body", parameters: [{ type: "text", text: code }] },
        { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
      ],
    },
  });
}

/** Marks an incoming message as read (blue ticks). Failures are ignored. */
export async function markRead(messageId: string): Promise<void> {
  await post({ status: "read", message_id: messageId }).catch(() => undefined);
}

/** Downloads customer media (image / voice note). Max 5 MB, so AI calls stay small. */
export async function downloadMedia(mediaId: string, maxBytes = 5_000_000): Promise<{ mimeType: string; data: string } | null> {
  const token = process.env.WHATSAPP_TOKEN;
  if (!token || !/^[0-9]{5,30}$/.test(mediaId)) return null;
  try {
    const meta = await fetch(graph(mediaId), { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
    if (!meta.ok) return null;
    const info = (await meta.json()) as { url?: string; mime_type?: string; file_size?: number };
    if (!info.url || (info.file_size ?? 0) > maxBytes) return null;
    const file = await fetch(info.url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
    if (!file.ok) return null;
    const buf = Buffer.from(await file.arrayBuffer());
    if (buf.length > maxBytes) return null;
    return { mimeType: (info.mime_type ?? "application/octet-stream").split(";")[0], data: buf.toString("base64") };
  } catch {
    return null;
  }
}

/** Reads the AI number's registration details (API Settings → "Check connection"). */
export async function phoneNumberInfo(): Promise<
  { ok: true; displayNumber: string; verifiedName: string; quality: string; status: string; throughput: string } | { ok: false; error: string }
> {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (!token || !phoneId) return { ok: false, error: "WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID are not set" };
  try {
    const res = await fetch(graph(`${phoneId}?fields=display_phone_number,verified_name,quality_rating,status,throughput`), {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
    const j = (await res.json()) as {
      display_phone_number?: string; verified_name?: string; quality_rating?: string; status?: string; throughput?: { level?: string };
      error?: { message?: string };
    };
    if (!res.ok) return { ok: false, error: (j.error?.message ?? `HTTP ${res.status}`).slice(0, 300) };
    return {
      ok: true,
      displayNumber: j.display_phone_number ?? "",
      verifiedName: j.verified_name ?? "",
      quality: j.quality_rating ?? "unknown",
      status: j.status ?? "unknown",
      throughput: j.throughput?.level ?? "",
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "network error" };
  }
}

// ------------------------------------------------------------------ webhook payload

export type InboundMessage = {
  waId: string;
  profileName: string | null;
  id: string;
  timestamp: number;
  type: string;
  text: string | null;
  mediaId: string | null;
  mimeType: string | null;
  location: { latitude: number; longitude: number; name?: string; address?: string } | null;
  /** The message this one replied to, when the customer used "Reply". */
  contextId: string | null;
};
export type StatusUpdate = { id: string; status: string; recipient: string; error: string | null };

type RawMessage = {
  from?: string; id?: string; timestamp?: string; type?: string;
  text?: { body?: string };
  image?: { id?: string; mime_type?: string; caption?: string };
  audio?: { id?: string; mime_type?: string };
  video?: { id?: string; mime_type?: string; caption?: string };
  document?: { id?: string; mime_type?: string; caption?: string; filename?: string };
  sticker?: { id?: string };
  location?: { latitude?: number; longitude?: number; name?: string; address?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  context?: { id?: string };
};

/** Flattens Meta's webhook JSON into messages + delivery statuses for the configured number. */
export function parseWebhook(payload: unknown, phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID): { messages: InboundMessage[]; statuses: StatusUpdate[] } {
  const messages: InboundMessage[] = [];
  const statuses: StatusUpdate[] = [];
  const entries = (payload as { entry?: { changes?: { field?: string; value?: Record<string, unknown> }[] }[] })?.entry ?? [];
  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      const v = change.value as {
        metadata?: { phone_number_id?: string };
        contacts?: { wa_id?: string; profile?: { name?: string } }[];
        messages?: RawMessage[];
        statuses?: { id?: string; status?: string; recipient_id?: string; errors?: { title?: string; message?: string }[] }[];
      } | undefined;
      if (!v) continue;
      if (phoneNumberId && v.metadata?.phone_number_id && v.metadata.phone_number_id !== phoneNumberId) continue;
      const names = new Map((v.contacts ?? []).map((c) => [c.wa_id ?? "", c.profile?.name ?? null]));
      for (const m of v.messages ?? []) {
        if (!m.from || !m.id) continue;
        const media = m.image ?? m.audio ?? m.video ?? m.document ?? m.sticker ?? null;
        const text =
          m.text?.body ??
          m.image?.caption ??
          m.video?.caption ??
          m.document?.caption ??
          m.button?.text ??
          m.interactive?.button_reply?.title ??
          m.interactive?.list_reply?.title ??
          null;
        messages.push({
          waId: m.from.replace(/\D/g, ""),
          profileName: names.get(m.from) ?? null,
          id: m.id,
          timestamp: Number(m.timestamp ?? 0) * 1000 || Date.now(),
          type: m.type ?? "unknown",
          text: text ? text.slice(0, 4000) : null,
          mediaId: media?.id ?? null,
          mimeType: (media as { mime_type?: string } | null)?.mime_type ?? null,
          location:
            m.location && typeof m.location.latitude === "number" && typeof m.location.longitude === "number"
              ? { latitude: m.location.latitude, longitude: m.location.longitude, name: m.location.name, address: m.location.address }
              : null,
          contextId: m.context?.id ?? null,
        });
      }
      for (const s of v.statuses ?? []) {
        if (!s.id || !s.status) continue;
        statuses.push({
          id: s.id,
          status: s.status,
          recipient: s.recipient_id ?? "",
          error: s.errors?.[0] ? (s.errors[0].message ?? s.errors[0].title ?? "error").slice(0, 300) : null,
        });
      }
    }
  }
  return { messages, statuses };
}
