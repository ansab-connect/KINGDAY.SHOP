/**
 * Public (browser-safe) configuration. NEXT_PUBLIC_* values are inlined at build time,
 * so they are read with literal property access.
 * Checked by hand (not with zod): this file is in every page's browser bundle, and zod
 * alone added ~32 KB (gzip) to each page.
 */
function isUrl(v: string): boolean {
  try {
    const u = new URL(v);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function readPublicEnv() {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || undefined;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || undefined;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || undefined;
  const problems: string[] = [];
  if (siteUrl !== undefined && !isUrl(siteUrl)) problems.push("NEXT_PUBLIC_SITE_URL is not a valid URL");
  if (supabaseUrl !== undefined && !isUrl(supabaseUrl)) problems.push("NEXT_PUBLIC_SUPABASE_URL is not a valid URL");
  if (supabaseAnonKey !== undefined && supabaseAnonKey.length < 20) problems.push("NEXT_PUBLIC_SUPABASE_ANON_KEY is too short");
  if (problems.length) throw new Error(`Invalid public environment variables: ${problems.join("; ")}`);
  return { siteUrl: siteUrl ?? "http://localhost:3000", supabaseUrl, supabaseAnonKey };
}

export const publicEnv: { siteUrl: string; supabaseUrl?: string; supabaseAnonKey?: string } = readPublicEnv();

/** True when Supabase URL and anon key are both present. */
export const isSupabaseConfigured = Boolean(publicEnv.supabaseUrl && publicEnv.supabaseAnonKey);

export function requireSupabasePublicEnv() {
  if (!publicEnv.supabaseUrl || !publicEnv.supabaseAnonKey) {
    throw new Error("Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  return { url: publicEnv.supabaseUrl, anonKey: publicEnv.supabaseAnonKey };
}
