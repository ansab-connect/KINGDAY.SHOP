/**
 * Store policies (Shipping, Returns, Warranty, Privacy, Terms), edited in
 * Admin → Website → Policies and kept in store_settings["marketing.policies"] (public).
 * Plain text: a blank line starts a new paragraph, "## " starts a heading, "- " a bullet.
 */
export const POLICIES_SETTING = "marketing.policies";
export const POLICIES_TAG = "policies";
export const POLICY_MAX = 20000;

export const POLICY_PAGES = {
  shipping: { title: "Shipping Policy", summary: "Delivery areas, timelines and charges." },
  returns: { title: "Returns & Refunds", summary: "How returns, replacements and refunds work." },
  warranty: { title: "Warranty Policy", summary: "What the warranty covers and how to claim it." },
  privacy: { title: "Privacy Policy", summary: "How we collect, use and protect your personal information." },
  terms: { title: "Terms of Service", summary: "The terms that apply when you use kingday.in." },
} as const;

export type PolicySlug = keyof typeof POLICY_PAGES;
export const POLICY_SLUGS = Object.keys(POLICY_PAGES) as PolicySlug[];
export const isPolicySlug = (s: string): s is PolicySlug => s in POLICY_PAGES;

export type PolicyEntry = { body: string; updatedAt: string | null };
export type Policies = Record<PolicySlug, PolicyEntry>;

export function emptyPolicies(): Policies {
  return Object.fromEntries(POLICY_SLUGS.map((s) => [s, { body: "", updatedAt: null }])) as Policies;
}

/** Reads the stored setting defensively: unknown keys are dropped, bad values become empty. */
export function parsePolicies(raw: unknown): Policies {
  const out = emptyPolicies();
  if (!raw || typeof raw !== "object") return out;
  for (const slug of POLICY_SLUGS) {
    const v = (raw as Record<string, unknown>)[slug];
    if (!v || typeof v !== "object") continue;
    const body = (v as { body?: unknown }).body;
    const at = (v as { updatedAt?: unknown }).updatedAt;
    out[slug] = {
      body: typeof body === "string" ? body.slice(0, POLICY_MAX) : "",
      updatedAt: typeof at === "string" && !Number.isNaN(Date.parse(at)) ? at : null,
    };
  }
  return out;
}

export type PolicyBlock = { kind: "h" | "p"; text: string } | { kind: "ul"; items: string[] };

/** Turns the plain text into headings, paragraphs and bullet lists (no HTML is ever trusted). */
export function policyBlocks(body: string): PolicyBlock[] {
  const blocks: PolicyBlock[] = [];
  for (const chunk of body.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    let para: string[] = [];
    let list: string[] = [];
    const flush = () => {
      if (para.length) blocks.push({ kind: "p", text: para.join(" ") });
      if (list.length) blocks.push({ kind: "ul", items: list });
      para = [];
      list = [];
    };
    for (const line of lines) {
      if (line.startsWith("## ")) {
        flush();
        blocks.push({ kind: "h", text: line.slice(3).trim() });
      } else if (/^[-•*] /.test(line)) {
        if (para.length) {
          blocks.push({ kind: "p", text: para.join(" ") });
          para = [];
        }
        list.push(line.slice(2).trim());
      } else {
        if (list.length) {
          blocks.push({ kind: "ul", items: list });
          list = [];
        }
        para.push(line);
      }
    }
    flush();
  }
  return blocks;
}
