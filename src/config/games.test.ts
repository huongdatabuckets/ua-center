import { describe, expect, test } from "vitest";
import type { GameInfo } from "@/lib/data/types";
import { platformLabel, storeUrl } from "./games";
import { SECTIONS, sectionBySlug } from "./sections";

const game = (platform: string, bundle = "com.sg.slice.master.drop.fest.jam"): GameInfo => ({
  id: "g", name: "G", bundle, platform, publisher: "P", orgId: 1, insightId: 1, files: [],
});

describe("game helpers", () => {
  test("Android games link to their Google Play page", () => {
    expect(storeUrl(game("android"))).toBe("https://play.google.com/store/apps/details?id=com.sg.slice.master.drop.fest.jam");
  });

  test("other platforms have no store link yet", () => {
    expect(storeUrl(game("ios"))).toBeNull();
  });

  test("bundle ids are URL-encoded", () => {
    expect(storeUrl(game("android", "a b&c"))).toBe("https://play.google.com/store/apps/details?id=a%20b%26c");
  });

  test.each([["android", "Android"], ["ios", "iOS"], ["web", "Web"]])("platform %s → %s", (raw, label) => {
    expect(platformLabel(raw)).toBe(label);
  });
});

describe("sections", () => {
  test("menu follows docs/SPEC.md and only Campaign Center works in Phase 1", () => {
    expect(SECTIONS.map((s) => s.label)).toEqual([
      "Overview", "Custom Dashboard", "Campaign Center", "Creative Center", "Site ID Center",
      "Custom Report", "Cohort", "Release Intel", "Prediction", "Settings",
    ]);
    expect(SECTIONS.filter((s) => s.ready).map((s) => s.slug)).toEqual(["campaign-center"]);
  });

  test("sectionBySlug finds sections and rejects unknown slugs", () => {
    expect(sectionBySlug("cohort")?.label).toBe("Cohort");
    expect(sectionBySlug("../etc")).toBeUndefined();
  });
});
