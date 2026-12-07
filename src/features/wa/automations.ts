import "server-only";
import { getAllProducts } from "@/features/catalog/queries";
import { fillPlaceholders, placeholderParams } from "@/features/wa/product-card";
import type { AutomationKey } from "@/features/wa/settings";
import { contactByWaId, inServiceWindow, loadSettings, log, queueJob, saveOutgoing, type Admin, type Contact } from "@/features/wa/store";
import { formatPaise } from "@/lib/format";
import { sendTemplate, sendText, toWaId } from "@/lib/whatsapp-cloud";

/**
 * Automation Center. A scan (cron) queues at most one job per customer + reason (dedupe keys),
 * and the job sender re-checks everything just before sending: opt-out, purchase completed,
 * the 24-hour window (else an approved template is required), quiet hours.
 * Only customers who messaged KING DAY on WhatsApp (opted in) and did not send STOP are messaged.
 */

type Tpl = { id: string; automation: AutomationKey; is_active: boolean; body: string | null; config: { delay_hours?: number; max_sends?: number }; meta_template_name: string | null; meta_language: string };

const H = 3600_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

export function inQuietHours(start: number, end: number, now = new Date()): boolean {
  const h = new Date(now.getTime() + 5.5 * H).getUTCHours(); // IST
  return start === end ? false : start > end ? h >= start || h < end : h >= start && h < end;
}

/** Next time quiet hours end (IST), as a Date. */
export function quietEnd(end: number, now = new Date()): Date {
  const ist = new Date(now.getTime() + 5.5 * H);
  const next = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), end, 0, 0) - 5.5 * H);
  return next.getTime() > now.getTime() ? next : new Date(next.getTime() + 24 * H);
}

async function contactsForUsers(admin: Admin, userIds: string[]): Promise<Map<string, Contact>> {
  const out = new Map<string, Contact>();
  if (!userIds.length) return out;
  const { data: linked } = await admin.from("wa_contacts").select("*").in("user_id", userIds);
  for (const c of (linked ?? []) as Contact[]) if (c.user_id) out.set(c.user_id, c);
  const missing = userIds.filter((u) => !out.has(u));
  if (missing.length) {
    const { data: profiles } = await admin.from("profiles").select("id, phone").in("id", missing);
    for (const p of (profiles ?? []) as { id: string; phone: string | null }[]) {
      const wa = toWaId(p.phone);
      const c = wa ? await contactByWaId(admin, wa) : null;
      if (c) out.set(p.id, c);
    }
  }
  return out;
}

export async function scanAutomations(admin: Admin): Promise<Record<string, number>> {
  const s = await loadSettings(admin);
  const counts: Record<string, number> = {};
  if (!s.automations.enabled) return counts;
  const { data } = await admin.from("wa_templates").select("id, automation, is_active, body, config, meta_template_name, meta_language").eq("kind", "automation").eq("is_active", true).eq("is_default", true);
  const tpls = (data ?? []) as Tpl[];
  const runAt = inQuietHours(s.automations.quiet_start, s.automations.quiet_end) ? quietEnd(s.automations.quiet_end) : new Date();
  const q = async (t: Tpl, c: Contact, key: string, payload: Record<string, unknown>) => {
    if (!c.opted_in || c.ai_mode === "paused") return;
    if (await queueJob(admin, { kind: "automation", contactId: c.id, dedupeKey: `auto:${t.automation}:${key}`, payload: { template_id: t.id, automation: t.automation, ...payload }, runAt })) {
      counts[t.automation] = (counts[t.automation] ?? 0) + 1;
    }
  };

  for (const t of tpls) {
    const delay = Math.max(0, t.config.delay_hours ?? 0) * H;
    try {
      if (t.automation === "abandoned_cart") {
        const { data: carts } = await admin.from("cart_items").select("user_id, variant_id, updated_at").lt("updated_at", ago(delay)).gt("updated_at", ago(delay + 7 * 24 * H)).limit(500);
        const byUser = new Map<string, { variant: string; at: string }>();
        for (const r of (carts ?? []) as { user_id: string; variant_id: string; updated_at: string }[]) {
          const prev = byUser.get(r.user_id);
          if (!prev || r.updated_at > prev.at) byUser.set(r.user_id, { variant: r.variant_id, at: r.updated_at });
        }
        const contacts = await contactsForUsers(admin, [...byUser.keys()]);
        for (const [user, cart] of byUser) {
          const c = contacts.get(user);
          if (!c) continue;
          const { count } = await admin.from("orders").select("id", { count: "exact", head: true }).eq("user_id", user).gt("placed_at", cart.at);
          if (count) continue;
          await q(t, c, `${user}:${cart.at.slice(0, 13)}`, { variant_id: cart.variant, user_id: user });
        }
      } else if (t.automation === "checkout_recovery" || t.automation === "payment_failed") {
        let query = admin.from("orders").select("id, order_number, user_id, customer_phone, customer_name, payment_status, status").eq("payment_method", "razorpay").gt("placed_at", ago(3 * 24 * H)).lt("placed_at", ago(delay)).not("status", "in", "(cancelled,refunded,returned)").limit(200);
        query = t.automation === "payment_failed" ? query.eq("payment_status", "failed") : query.eq("payment_status", "pending");
        const { data: orders } = await query;
        for (const o of (orders ?? []) as { id: string; order_number: string; customer_phone: string; customer_name: string }[]) {
          const wa = toWaId(o.customer_phone);
          const c = wa ? await contactByWaId(admin, wa) : null;
          if (c) await q(t, c, o.id, { order_id: o.id, order: o.order_number, name: o.customer_name });
        }
      } else if (t.automation === "price_drop" || t.automation === "back_in_stock") {
        const products = new Map((await getAllProducts()).map((p) => [p.id, p]));
        const { data: rows } = await admin.from("wa_contacts").select("*").eq("opted_in", true).neq("interests", "{}").gt("last_contact_at", ago(60 * 24 * H)).limit(1000);
        for (const c of (rows ?? []) as Contact[]) {
          for (const [pid, snap] of Object.entries(c.interests ?? {})) {
            const p = products.get(pid);
            if (!p) continue;
            if (t.automation === "price_drop" && p.price < snap.price && p.stock > 0) await q(t, c, `${c.id}:${pid}:${p.price}`, { product_id: pid, price: p.price });
            if (t.automation === "back_in_stock" && !snap.in_stock && p.stock > 0) await q(t, c, `${c.id}:${pid}:${snap.at.slice(0, 10)}`, { product_id: pid });
          }
        }
      } else if (t.automation === "follow_up") {
        const { data: due } = await admin.from("wa_contacts").select("*").lte("follow_up_at", new Date().toISOString()).not("stage", "in", "(converted,lost)").limit(200);
        for (const c of (due ?? []) as Contact[]) await q(t, c, `${c.id}:manual:${(c as unknown as { follow_up_at: string }).follow_up_at}`, {});
        const { data: quiet } = await admin.from("wa_contacts").select("*").in("stage", ["interested", "hot", "ready"]).eq("ai_mode", "ai").lt("last_contact_at", ago(delay)).gt("last_contact_at", ago(delay + 3 * 24 * H)).limit(200);
        for (const c of (quiet ?? []) as Contact[]) await q(t, c, `${c.id}:${c.stage}`, {});
      } else if (t.automation === "retention") {
        const { data: buyers } = await admin.from("wa_contacts").select("*").eq("stage", "converted").lt("converted_at", ago(delay)).gt("converted_at", ago(delay + 7 * 24 * H)).limit(200);
        for (const c of (buyers ?? []) as Contact[]) await q(t, c, c.id, {});
      }
    } catch (e) {
      await log(admin, "error", "automation", `Scan ${t.automation} failed: ${e instanceof Error ? e.message : "error"}`);
    }
  }
  return counts;
}

/** Sends one queued automation / campaign message (re-checks every rule first). */
export async function sendAutomation(admin: Admin, contactId: string, payload: Record<string, unknown>): Promise<string> {
  const { data } = await admin.from("wa_contacts").select("*").eq("id", contactId).maybeSingle();
  const c = data as Contact | null;
  if (!c) return "skip: no contact";
  if (!c.opted_in) return "skip: opted out";
  const { data: t } = await admin.from("wa_templates").select("id, automation, is_active, body, config, meta_template_name, meta_language").eq("id", String(payload.template_id ?? "")).maybeSingle();
  const tpl = t as Tpl | null;
  if (!tpl || !tpl.is_active || !tpl.body) return "skip: template off";
  const kind = tpl.automation;
  if (kind !== "retention" && c.stage === "converted" && kind !== "new_product" && kind !== "special_offer") return "skip: already bought";
  // Stop reminders after a successful purchase.
  if (payload.order_id) {
    const { data: o } = await admin.from("orders").select("payment_status, status").eq("id", String(payload.order_id)).maybeSingle();
    const order = o as { payment_status: string; status: string } | null;
    if (!order || order.payment_status === "paid" || ["cancelled", "refunded", "returned"].includes(order.status)) return "skip: order settled";
  }
  if (kind === "abandoned_cart" && payload.user_id) {
    const { count } = await admin.from("cart_items").select("variant_id", { count: "exact", head: true }).eq("user_id", String(payload.user_id));
    if (!count) return "skip: cart empty";
  }
  const products = await getAllProducts();
  const p =
    (payload.product_id ? products.find((x) => x.id === payload.product_id) : undefined) ??
    (payload.variant_id ? products.find((x) => x.variants.some((v) => v.id === payload.variant_id)) : undefined) ??
    products.find((x) => x.id === Object.entries(c.interests ?? {}).sort((a, b) => b[1].at.localeCompare(a[1].at))[0]?.[0]);
  if ((kind === "back_in_stock" || kind === "price_drop") && (!p || p.stock <= 0)) return "skip: product unavailable";
  const values: Record<string, string> = {
    name: String(payload.name ?? c.name ?? c.profile_name ?? "there").split(" ")[0],
    product: p?.name ?? "your product",
    price: p ? formatPaise(p.price) : "",
    order: String(payload.order ?? ""),
    offer: String(payload.offer ?? ""),
  };
  const body = fillPlaceholders(String(payload.text ?? tpl.body), values);
  let r;
  if (inServiceWindow(c) && !payload.force_template) r = await sendText(c.wa_id, body);
  else if (tpl.meta_template_name) r = await sendTemplate(c.wa_id, tpl.meta_template_name, tpl.meta_language || "en", placeholderParams(tpl.body, values));
  else return "skip: outside 24h window and no approved Meta template set";
  await saveOutgoing(admin, c.id, {
    sender: "automation", kind: r.ok && !inServiceWindow(c) ? "template" : "text", body, waMessageId: r.ok ? r.id : null,
    status: r.ok ? "sent" : "failed", error: r.ok ? null : r.error, productIds: p ? [p.id] : [], meta: { automation: kind },
  });
  if (r.ok && p && (kind === "price_drop" || kind === "back_in_stock")) {
    await admin.from("wa_contacts").update({ interests: { ...c.interests, [p.id]: { ...c.interests[p.id], price: p.price, in_stock: true, at: new Date().toISOString(), name: p.name } } }).eq("id", c.id);
  }
  if (r.ok && (payload.follow_up_clear || kind === "follow_up")) await admin.from("wa_contacts").update({ follow_up_at: null }).eq("id", c.id);
  if (!r.ok) throw new Error(r.error);
  return "sent";
}
