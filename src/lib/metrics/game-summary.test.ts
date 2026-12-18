import { describe, expect, test } from "vitest";
import { leaf } from "../../../tests/fixtures/leaf.ts";
import { summarizeGame } from "./game-summary";

describe("summarizeGame (All Apps card)", () => {
  test("averages cost and daily revenue (ad + IAP) over the distinct dates with data", () => {
    const rows = [
      leaf({ date: 20261215, campaign: "A", costs: 100, ad_rev: 30, iap_rev: 10 }),
      leaf({ date: 20261215, campaign: "B", costs: 50, ad_rev: 20 }),
      leaf({ date: 20261217, campaign: "A", costs: 30, ad_rev: 5, iap_rev: 5 }),
    ];

    expect(summarizeGame(rows)).toEqual({ avgDailyCost: 90, avgDailyRevenue: 35, firstDate: 20261215, lastDate: 20261217, days: 2 });
  });

  test("no rows → null figures", () => {
    expect(summarizeGame([])).toEqual({ avgDailyCost: null, avgDailyRevenue: null, firstDate: null, lastDate: null, days: 0 });
  });
});
