import { describe, expect, test } from "vitest";
import { campaignLabel, countryLabel, dateLabel, networkInfo } from "./dimension-labels";

describe("networkInfo", () => {
  test.each([
    ["applovin", "Applovin"],
    ["googleadwords_int", "Google"],
    ["tiktokglobal_int", "TikTok"],
    ["Facebook Ads", "Facebook"],
    ["mintegral_int", "Mintegral"],
    ["organic", "Organic"],
    ["unattributed", "Unattributed"],
    ["unity", "Unity"],
    ["someNewNetwork", "SomeNewNetwork"],
    ["", "(none)"],
  ])("%s → %s", (raw, label) => {
    expect(networkInfo(raw).label).toBe(label);
  });

  test("known networks have a fixed color, unknown ones a neutral color", () => {
    expect(networkInfo("applovin").color).toMatch(/^#[0-9a-f]{6}$/i);
    expect(networkInfo("x1").color).toBe(networkInfo("x2").color);
  });
});

describe("campaignLabel", () => {
  test("'none' reads Organic on the organic network, '(none)' elsewhere", () => {
    expect(campaignLabel("organic", "none")).toBe("Organic");
    expect(campaignLabel("unattributed", "none")).toBe("(none)");
    expect(campaignLabel("applovin", "")).toBe("(none)");
    expect(campaignLabel("applovin", "AL_US_ROAS")).toBe("AL_US_ROAS");
  });
});

describe("countryLabel", () => {
  test("shows flag and 'Name (CODE)'", () => {
    expect(countryLabel("US")).toEqual({ flag: "🇺🇸", label: "United States (US)", code: "US" });
  });

  test("AppsFlyer UK becomes GB", () => {
    expect(countryLabel("UK")).toEqual({ flag: "🇬🇧", label: "United Kingdom (GB)", code: "GB" });
  });

  test.each([["ZZ"], [""], ["??"]])("%j reads Unknown without a flag", (code) => {
    expect(countryLabel(code)).toEqual({ flag: "", label: "Unknown", code: code.toUpperCase() });
  });

  test("lower-case codes are accepted", () => {
    expect(countryLabel("vn").label).toBe("Vietnam (VN)");
  });
});

describe("dateLabel", () => {
  test("formats yyyymmdd as yyyy-mm-dd (Ddd) in UTC", () => {
    expect(dateLabel(20261213)).toBe("2026-12-13 (Sun)");
    expect(dateLabel(20270101)).toBe("2027-01-01 (Fri)");
  });
});
