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
};

export function recommendedAction(stage: Stage, handover = false): string {
  if (handover) return "Customer asked for a person — reply in the WhatsApp Inbox now.";
  if (stage === "ready") return "Call the customer now and confirm the order.";
  if (stage === "hot") return "Call within 1 hour; answer remaining questions and offer the best deal.";
  return "Follow up today with photos / a short call.";
}

export function buildLeadReport(r: LeadReport): string {
  const priority = r.handover ? "Immediate" : PRIORITY[r.stage] ?? "Normal";
  const clip = (s: string | null, n: number) => (s ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : "-");
  return [
    r.handover ? "*KING DAY – CUSTOMER NEEDS A PERSON*" : "*KING DAY – NEW LEAD ALERT*",
    "",
    `Customer Name: ${r.name || "-"}`,
    `Phone Number: +${r.waId}`,
    `Location: ${r.location || "-"}`,
    `Lead Category: ${STAGE_LABEL[r.stage]}`,
    `Lead Score: ${r.score}/100`,
    `Interested Product: ${r.product || "-"}`,
    `Product Price: ${r.price ? formatPaise(r.price) : "-"}`,
    `Conversation Overview: ${clip(r.summary, 400)}`,
    `Important Questions: ${r.questions.length ? r.questions.slice(-4).map((q) => clip(q, 80)).join(" | ") : "-"}`,
    `Purchase Intent: ${r.intent || "-"}`,
    `Last Message: ${clip(r.lastMessage, 200)}`,
    `Recommended Team Action: ${r.action}`,
    `Admin Conversation Link: ${r.link}`,
    `Priority: *${priority}*`,
  ].join("\n");
}

/** Short single-line version used as the body parameter of an approved Meta template. */
export function buildLeadReportParams(r: LeadReport): string[] {
  const priority = r.handover ? "Immediate" : PRIORITY[r.stage] ?? "Normal";
  const flat = (s: string) => s.replace(/[\n\t]+/g, " ").replace(/ {4,}/g, "   ").slice(0, 900);
  return [
    flat(`${r.name || "Customer"} (+${r.waId})${r.location ? `, ${r.location}` : ""}`),
    flat(`${STAGE_LABEL[r.stage]} · ${r.score}/100 · ${priority}`),
    flat(`${r.product || "-"}${r.price ? ` (${formatPaise(r.price)})` : ""}`),
    flat(r.summary || r.lastMessage || "-"),
    flat(r.link),
  ];
}
