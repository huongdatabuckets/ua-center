import { describe, expect, test } from "vitest";
import { leaf } from "../../../tests/fixtures/leaf.ts";
import type { MetricContext } from "./accumulator";
import { dailySeries } from "./daily-series";

const CTX: MetricContext = { storeFeePct: 0, lastDataDate: 20261217 };

describe("dailySeries (mini chart)", () => {
  const rows = [
    leaf({ date: 20261215, campaign: "A", costs: 10, install_att: 5 }),
    leaf({ date: 20261215, campaign: "B", costs: 30, install_att: 5 }),
    leaf({ date: 20261217, campaign: "A", costs: 8, install_att: 4, cohort_age: 0 }),
  ];

  test("one point per day of the range, from the same leaves filtered by day", () => {
    expect(dailySeries(rows, "attecpi", 20261215, 20261217, CTX)).toEqual([
      { date: 20261215, value: 4 },
      { date: 20261216, value: null },
      { date: 20261217, value: 2 },
    ]);
  });

  test("milestone metrics keep the maturity rule per day", () => {
    const aged = [leaf({ date: 20261210, cohort_age: 7, install_att: 10, Ad_rev_D7: 5 }), leaf({ date: 20261211, cohort_age: 6, install_att: 10, Ad_rev_D7: 5 })];
    expect(dailySeries(aged, "d7ltv", 20261210, 20261211, CTX)).toEqual([
      { date: 20261210, value: 0.5 },
      { date: 20261211, value: null },
    ]);
  });

  test("rejects an inverted range", () => {
    expect(() => dailySeries(rows, "spend", 20261217, 20261215, CTX)).toThrow(/range/);
  });
});
