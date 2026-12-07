import type { Stage } from "@/features/wa/settings";

/**
 * Lead score (0–100) and stage, computed in code from signals collected over the WHOLE
 * conversation (the AI only reports what the customer said). Rules:
 * - one message can never make a Hot Lead or Ready to Buy (needs 3+ customer messages and
 *   several buying signals);
 * - the AI never moves a lead backwards, never touches Converted, and never overrides a score
 *   staff locked by hand.
 */

export type Signals = {
  asked_price?: boolean;
  asked_delivery?: boolean;
  asked_emi?: boolean;
  asked_warranty?: boolean;
  asked_stock?: boolean;
  asked_payment?: boolean;
  asked_visit?: boolean;
  /** Budget in rupees, when the customer gave one. */
  budget?: number | null;
  chose_product?: boolean;
  wants_to_buy?: boolean;
  gave_location?: boolean;
  gave_name?: boolean;
  objections?: number;
  not_interested?: boolean;
  bought_elsewhere?: boolean;
  /** Number of distinct products the customer asked about. */
  products?: number;
};

/** Merges new signals into the stored ones: flags stay true once seen, counters add up. */
export function mergeSignals(old: Signals, next: Signals): Signals {
  const out: Signals = { ...old };
  for (const [k, v] of Object.entries(next) as [keyof Signals, unknown][]) {
    if (k === "objections") out.objections = Math.min(10, (old.objections ?? 0) + (Number(v) > 0 ? 1 : 0));
    else if (k === "products") out.products = Math.max(old.products ?? 0, Number(v) || 0);
    else if (k === "budget") {
      if (typeof v === "number" && v > 0) out.budget = Math.round(v);
    } else if (k === "not_interested" || k === "bought_elsewhere") (out as Record<string, unknown>)[k] = Boolean(v);
    else if (v === true) (out as Record<string, unknown>)[k] = true;
  }
  // A customer who comes back wanting to buy is interested again.
  if (next.wants_to_buy || next.chose_product) out.not_interested = false;
  return out;
}

export function scoreLead(s: Signals, customerMessages: number): number {
  let score = Math.min(10, customerMessages * 2);
  if ((s.products ?? 0) > 0) score += 12;
  if ((s.products ?? 0) > 1) score += 3;
  if (s.asked_price) score += 8;
  if (s.asked_delivery) score += 8;
  if (s.asked_emi) score += 7;
  if (s.asked_warranty) score += 4;
  if (s.asked_stock) score += 4;
  if (s.asked_payment) score += 9;
  if (s.asked_visit) score += 7;
  if (s.budget) score += 6;
  if (s.chose_product) score += 12;
  if (s.gave_location) score += 7;
  if (s.gave_name) score += 3;
  if (s.wants_to_buy) score += 20;
  score -= Math.min(10, (s.objections ?? 0) * 3);
  if (s.not_interested || s.bought_elsewhere) score = Math.min(score, 15);
  return Math.max(0, Math.min(100, Math.round(score)));
}

const RANK: Record<Stage, number> = { new: 0, follow_up: 0, lost: 0, interested: 1, hot: 2, ready: 3, converted: 4 };
export const stageRank = (s: Stage) => RANK[s];

function buyingSignals(s: Signals): number {
  return [s.asked_price, s.asked_delivery, s.asked_emi, s.asked_payment, s.asked_visit, s.chose_product, s.gave_location, s.budget, s.wants_to_buy].filter(Boolean).length;
}

/** Stage the signals justify (before comparing with the current stage). */
export function stageFor(score: number, s: Signals, customerMessages: number): Stage {
  if (s.not_interested || s.bought_elsewhere) return "lost";
  const strong = buyingSignals(s);
  if (score >= 75 && customerMessages >= 3 && strong >= 3 && (s.wants_to_buy || (s.chose_product && (s.gave_location || s.asked_payment)))) return "ready";
  if (score >= 40 && customerMessages >= 3 && strong >= 2) return "hot";
  if (score >= 20 && ((s.products ?? 0) > 0 || strong >= 1)) return "interested";
  return "new";
}

/**
 * Next stored stage + score. `locked` = staff set them by hand.
 */
export function nextLead(
  current: { stage: Stage; score: number; locked: boolean },
  signals: Signals,
  customerMessages: number,
): { stage: Stage; score: number } {
  if (current.locked || current.stage === "converted") return { stage: current.stage, score: current.score };
  const score = scoreLead(signals, customerMessages);
  const target = stageFor(score, signals, customerMessages);
  if (target === "lost") return { stage: current.stage === "new" ? "new" : "lost", score };
  // Lost / follow-up leads that come back re-enter the funnel; otherwise never move backwards.
  if (current.stage === "lost" || current.stage === "follow_up") {
    return { stage: RANK[target] >= 1 ? target : current.stage, score };
  }
  return { stage: RANK[target] > RANK[current.stage] ? target : current.stage, score: Math.max(score, RANK[target] >= RANK[current.stage] ? score : current.score) };
}

export type Priority = "Normal" | "High" | "Immediate";
export const PRIORITY: Partial<Record<Stage, Priority>> = { interested: "Normal", hot: "High", ready: "Immediate" };

/** Report to the main number only when priority rises (never twice for the same stage). */
export function shouldReport(stage: Stage, lastReported: string | null, enabled: { interested: boolean; hot: boolean; ready: boolean }): boolean {
  if (stage !== "interested" && stage !== "hot" && stage !== "ready") return false;
  if (!enabled[stage]) return false;
  const last = lastReported && lastReported in RANK ? RANK[lastReported as Stage] : 0;
  return RANK[stage] > last;
}
