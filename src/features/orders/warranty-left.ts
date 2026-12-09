/**
 * Warranty time left on a delivered order line. Pure: no server or browser APIs, so it can be
 * unit-tested and used anywhere. Calendar days are counted in India time (Asia/Kolkata).
 */

/** `start` (YYYY-MM-DD) is set when staff issue the warranty on delivery; else it starts on the delivery day. */
export type WarrantyTerm = { label: string; coverage: string | null; months: number | null; start?: string | null };

const DAY_MS = 86_400_000;
const istParts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });
const dayFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** "5 Months …" → 5, "1 Year …" → 12, "18 months" → 18. Null when no length is written. */
export function parseWarrantyMonths(text: string): number | null {
  const m = /(\d+(?:\.\d+)?)\s*(months?|mos?|years?|yrs?)\b/i.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  const months = /^y/i.test(m[2]) ? n * 12 : n;
  return Number.isFinite(months) && months > 0 ? Math.round(months) : null;
}

/** "5 Months Limited Battery Warranty" → "Battery". */
function coverageFromLabel(label: string): string | null {
  const m = /limited\s+(.+?)\s+warranty/i.exec(label);
  return m ? m[1].trim() : null;
}

/** The warranties on an order line, from its order-time snapshot, else from the label text. */
export function warrantyTerms(warranty: string | null, snapshot: unknown): WarrantyTerm[] {
  if (Array.isArray(snapshot) && snapshot.length > 0) {
    return snapshot.flatMap((w): WarrantyTerm[] => {
      if (!w || typeof w !== "object") return [];
      const r = w as Record<string, unknown>;
      const label = typeof r.label === "string" ? r.label : typeof r.name === "string" ? r.name : "";
      const months = typeof r.months === "number" && r.months > 0 ? r.months : parseWarrantyMonths(label);
      const coverage = typeof r.coverage === "string" && r.coverage.trim() ? r.coverage.trim() : coverageFromLabel(label);
      const start = typeof r.start === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.start) ? r.start : null;
      return label ? [{ label, coverage, months, ...(start ? { start } : {}) }] : [];
    });
  }
  if (!warranty) return [];
  return warranty
    .split(" · ")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((label) => ({ label, coverage: coverageFromLabel(label), months: parseWarrantyMonths(label) }));
}

/** When the order was delivered: the last "delivered" status change, else a shipment's delivered time. */
export function deliveredAt(
  history: { to_status: string; created_at: string }[],
  shipments: { delivered_at?: string | null }[] = [],
): Date | null {
  const times = history.filter((h) => h.to_status === "delivered").map((h) => Date.parse(h.created_at));
  if (times.length === 0) times.push(...shipments.map((s) => (s.delivered_at ? Date.parse(s.delivered_at) : NaN)));
  const valid = times.filter(Number.isFinite);
  return valid.length ? new Date(Math.max(...valid)) : null;
}

/** India-time calendar day of an instant, as a UTC-midnight timestamp. */
function istDay(d: Date): number {
  const [y, m, day] = istParts.format(d).split("-").map(Number);
  return Date.UTC(y, m - 1, day);
}

/** Start day + N months; 31 Jan + 1 month → 28/29 Feb. */
function addMonths(dayUtc: number, months: number): number {
  const d = new Date(dayUtc);
  const y = d.getUTCFullYear();
  const target = d.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, target + 1, 0)).getUTCDate();
  return Date.UTC(y, target, Math.min(d.getUTCDate(), lastDay));
}

export type WarrantyLeft = { daysLeft: number; ended: boolean; startsOn: string; endsOn: string };

/** A warranty that starts on the delivery day (India time). Ended once the end day is reached. */
export function warrantyLeft(delivered: Date, months: number, now: Date): WarrantyLeft {
  const start = istDay(delivered);
  const end = addMonths(start, months);
  const daysLeft = Math.max(0, Math.round((end - istDay(now)) / DAY_MS));
  return { daysLeft, ended: daysLeft === 0, startsOn: dayFmt.format(new Date(start)), endsOn: dayFmt.format(new Date(end)) };
}

export type WarrantyDetails = { heading: string; startsOn: string; endsOn: string | null; status: string | null };

/**
 * What a delivered order line shows for one warranty. Without a known length it shows the name
 * and start date only.
 */
export function warrantyDetails(term: WarrantyTerm, deliveredOn: Date, now: Date): WarrantyDetails {
  // Issued start day (India time) wins over the delivery day.
  const delivered = term.start ? new Date(`${term.start}T12:00:00+05:30`) : deliveredOn;
  const heading = `Warranty: Yes – ${term.label}`;
  if (!term.months) return { heading, startsOn: dayFmt.format(new Date(istDay(delivered))), endsOn: null, status: null };
  const left = warrantyLeft(delivered, term.months, now);
  const status = left.ended ? `Ended on ${left.endsOn}` : `${left.daysLeft} ${left.daysLeft === 1 ? "day" : "days"} left`;
  return { heading, startsOn: left.startsOn, endsOn: left.endsOn, status };
}
