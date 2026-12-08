import { formatPaise } from "@/lib/format";
import { PRIORITY } from "@/features/wa/scoring";
import { STAGE_LABEL, type Stage } from "@/features/wa/settings";

/** KING DAY – NEW LEAD ALERT text for the main business WhatsApp number. */

export type LeadReport = {
  name: string | null;
  waId: string;
  location: string | null;
  stage: Stage;
  score: number;
  product: string | null;
  price: number | null;
  summary: string | null;
  questions: string[];
  intent: string | null;
  lastMessage: string | null;
  action: string;
  link: string;
  handover?: boolean;
  /** Why staff must look now (e.g. payment screenshot to verify). */
  reason?: string | null;
};

export function recommendedAction(stage: Stage, handover = false): string {
  if (handover) return "Customer asked for a person — reply in the WhatsApp Inbox now.";
  if (stage === "ready") return "Call the customer now and confirm the order.";
  if (stage === "hot") return "Call within 1 hour; answer remaining questions and offer the best deal.";
  return "Follow up today with photos / a short call.";
}

/** Tap-to-chat link for a customer's number (opens WhatsApp straight to them). */
export const waLink = (waId: string) => `https://wa.me/${waId.replace(/\D/g, "")}`;

/** Lead alert in clear sections; overview and questions come in Malayalam from the AI. */
export function buildLeadReport(r: LeadReport): string {
  const priority = r.handover ? "Immediate" : PRIORITY[r.stage] ?? "Normal";
  const clip = (s: string | null, n: number) => (s ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : "-");
  const qs = r.questions.slice(-4).map((q) => `• ${clip(q, 100)}`);
  return [
    r.handover ? "*KING DAY – CUSTOMER NEEDS A PERSON*" : "*KING DAY – NEW LEAD ALERT*",
    "",
    `👤 *${r.name || "Customer"}* · ${STAGE_LABEL[r.stage]} (${r.score}/100)`,
    `📞 ${waLink(r.waId)}`,
    ...(r.location ? [`📍 ${r.location}`] : []),
    ...(r.reason ? ["", `⚠️ ${clip(r.reason, 200)}`] : []),
    "",
    "🛒 *Product & Price*",
    r.product ? `${r.product}${r.price ? ` – ${formatPaise(r.price)}` : ""}` : "-",
    "",
    "📝 *Customer Overview*",
    clip(r.summary, 400),
    "",
    "❓ *Customer Asked*",
    ...(qs.length ? qs : ["-"]),
    "",
    `💬 Last message: ${clip(r.lastMessage, 200)}`,
    `✅ Action: ${r.action}`,
    `🔗 Admin chat: ${r.link}`,
    `Priority: *${priority}*`,
  ].join("\n");
}

/** Short single-line version used as the body parameter of an approved Meta template. */
export function buildLeadReportParams(r: LeadReport): string[] {
  const priority = r.handover ? "Immediate" : PRIORITY[r.stage] ?? "Normal";
  const flat = (s: string) => s.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").slice(0, 900);
  return [
    flat(`${r.name || "Customer"} ${waLink(r.waId)}${r.location ? `, ${r.location}` : ""}`),
    flat(`${STAGE_LABEL[r.stage]} · ${r.score}/100 · ${priority}`),
    flat(`${r.product || "-"}${r.price ? ` (${formatPaise(r.price)})` : ""}`),
    flat(r.summary || r.lastMessage || "-"),
    flat(r.link),
  ];
}
