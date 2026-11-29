import { getActiveHeroTheme } from "@/features/marketing/hero-themes";

/**
 * Season colours inside the pages while a campaign is live (Admin → Season & Theme).
 * The KING DAY brand itself (logo, royal purple, gold buttons, text) never changes: only the
 * soft surface tints follow the campaign: page background, light chips and panels.
 * STANDARD / default theme: nothing is overridden.
 */
export async function SeasonColors() {
  const theme = await getActiveHeroTheme();
  if (theme.kind === "default") return null;
  const [a, b] = theme.sky;
  const css = `:root{--color-canvas:color-mix(in srgb, ${b} 7%, #f7f6fa);--color-royal-50:color-mix(in srgb, ${b} 14%, #ffffff);--color-royal-100:color-mix(in srgb, ${a} 20%, #ffffff);--season-accent:${theme.accent};}`;
  return <style id="kd-season-colors">{css}</style>;
}
