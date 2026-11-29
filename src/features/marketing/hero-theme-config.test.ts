import { describe, expect, it } from "vitest";
import { charactersFromMetadata, DEFAULT_HERO_THEMES, heroThemesValue, KING, MONTHLY_CAMPAIGNS, resolveHeroTheme, todayInIndia } from "./hero-theme-config";

const pickOn = (day: string) => resolveHeroTheme(DEFAULT_HERO_THEMES, day).id;

describe("hero themes", () => {
  it("built-in themes are valid", () => {
    expect(heroThemesValue.safeParse(DEFAULT_HERO_THEMES).success).toBe(true);
  });
  it("festival beats season, season beats default, default returns after", () => {
    expect(pickOn("2027-04-10")).toBe("summer"); // yearly season
    expect(pickOn("2028-04-10")).toBe("summer"); // repeats next year
    expect(pickOn("2026-12-20")).toBe("christmas");
    expect(pickOn("2027-01-02")).toBe("new-year"); // wraps over 31 Dec
    expect(pickOn("2027-02-20")).toBe("royal");
  });
  it("disabled and one-off campaigns only run when active and in range", () => {
    expect(pickOn("2027-09-05")).toBe("royal"); // Onam is off by default
    const onamOn = { ...DEFAULT_HERO_THEMES, themes: DEFAULT_HERO_THEMES.themes.map((t) => (t.id === "onam" ? { ...t, enabled: true } : t)) };
    expect(resolveHeroTheme(onamOn, "2027-09-05").id).toBe("onam");
    expect(resolveHeroTheme(onamOn, "2028-09-05").id).toBe("royal"); // not yearly
  });
  it("uses India's date", () => {
    expect(todayInIndia(new Date("2026-12-31T19:00:00Z"))).toBe("2027-01-01");
  });
  it("reads at most 3 valid characters from account metadata", () => {
    expect(charactersFromMetadata({ characters: [KING] })).toHaveLength(1);
    expect(charactersFromMetadata({ characters: [KING, KING, KING, KING] })).toEqual([]);
    expect(charactersFromMetadata(null)).toEqual([]);
  });
});

describe("website theme modes", () => {
  const withMode = (mode: "auto" | "standard" | "campaign", active_id: string | null = null) => heroThemesValue.parse({ ...DEFAULT_HERO_THEMES, mode, active_id, themes: [...DEFAULT_HERO_THEMES.themes, ...MONTHLY_CAMPAIGNS] });

  it("old saved data (no mode, no banner) still parses as automatic", () => {
    const old = { default_id: "royal", themes: DEFAULT_HERO_THEMES.themes.map(({ banner: _b, ...t }) => t) };
    const v = heroThemesValue.parse(old);
    expect(v.mode).toBe("auto");
    expect(v.themes[0].banner.product_ids).toEqual([]);
  });

  it("STANDARD always shows the default theme, even on Christmas", () => {
    expect(resolveHeroTheme(withMode("standard"), "2026-12-25").id).toBe("royal");
  });

  it("an activated campaign wins whatever the date", () => {
    expect(resolveHeroTheme(withMode("campaign", "march-summer"), "2026-12-25").id).toBe("march-summer");
  });

  it("an activated campaign that is switched off falls back to automatic", () => {
    const v = withMode("campaign", "march-summer");
    v.themes = v.themes.map((t) => (t.id === "march-summer" ? { ...t, enabled: false } : t));
    expect(resolveHeroTheme(v, "2026-06-10").id).toBe("royal");
  });

  it("monthly campaigns carry their headline", () => {
    expect(MONTHLY_CAMPAIGNS.find((t) => t.id === "january-new-year")?.banner.headline).toBe("NEW YEAR, NEW MOVES");
    expect(resolveHeroTheme(withMode("auto"), "2027-01-15").id).toBe("january-new-year");
  });
});
