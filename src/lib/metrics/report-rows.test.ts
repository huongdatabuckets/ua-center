import { describe, expect, test } from "vitest";
import { leaf } from "../../../tests/fixtures/leaf";
import { selectReportRows, toLoadParams } from "./report-rows";
import type { DimensionFilter } from "./filters";

const RANGE = { from: 20261210, to: 20261212 };

describe("toLoadParams", () => {
  test("passes the date range and one equals filter per dimension to the data source", () => {
    const filters: DimensionFilter[] = [
      { dimension: "network", op: "equals", values: ["applovin"] },
      { dimension: "country", op: "notEqual", values: ["US"] },
      { dimension: "campaign", op: "equals", values: [] },
    ];

    expect(toLoadParams(RANGE, filters)).toEqual({ ...RANGE, network: ["applovin"] });
  });

  test("leaves a dimension with two equals lines to the browser-side filter", () => {
    const filters: DimensionFilter[] = [
      { dimension: "network", op: "equals", values: ["applovin", "unity"] },
      { dimension: "network", op: "equals", values: ["unity"] },
    ];

    expect(toLoadParams(RANGE, filters)).toEqual(RANGE);
  });
});

describe("selectReportRows", () => {
  const LAST = 20261217;
  const base = { storeFeePct: 0, lastDataDate: LAST, status: "all" as const, topLevel: "network" as const, metricFilters: [], dimensionFilters: [] };

  test("applies not-equal dimension filters and builds the metric context", () => {
    const rows = [leaf({ country: "US" }), leaf({ country: "VN" })];

    const result = selectReportRows({ ...base, rangeRows: rows, allRows: rows, storeFeePct: 15, dimensionFilters: [{ dimension: "country", op: "notEqual", values: ["US"] }] });

    expect(result.rows.map((r) => r.country)).toEqual(["VN"]);
    expect(result.ctx).toEqual({ storeFeePct: 15, lastDataDate: LAST });
  });

  test("campaign status comes from all loaded data, not only the date range", () => {
    const old = leaf({ campaign: "A", date: 20261210, costs: 5 });
    const today = leaf({ campaign: "A", date: LAST, costs: 5 });
    const stopped = leaf({ campaign: "B", date: 20261210, costs: 5 });

    const result = selectReportRows({ ...base, status: "running", rangeRows: [old, stopped], allRows: [old, today, stopped] });

    expect(result.rows).toEqual([old]);
    expect(result.statuses.get("applovin\u0000B")).toBe("notRunning");
  });

  test("metric filters keep whole groups of the view's top level", () => {
    const rows = [
      leaf({ network: "applovin", country: "US", costs: 80 }),
      leaf({ network: "applovin", country: "VN", costs: 30 }),
      leaf({ network: "unity", country: "US", costs: 10 }),
    ];
    const metricFilters = [{ metricId: "spend", min: 50, max: null }];

    const byNetwork = selectReportRows({ ...base, rangeRows: rows, allRows: rows, metricFilters });
    const byCountry = selectReportRows({ ...base, rangeRows: rows, allRows: rows, metricFilters, topLevel: "country" });

    expect(byNetwork.rows).toEqual(rows.slice(0, 2));
    expect(byCountry.rows).toEqual([rows[0], rows[2]]);
  });

  test("without grouping, metric filters test each leaf alone", () => {
    const rows = [leaf({ country: "US", costs: 80 }), leaf({ country: "VN", costs: 30 })];

    const result = selectReportRows({ ...base, rangeRows: rows, allRows: rows, topLevel: undefined, metricFilters: [{ metricId: "spend", min: 50, max: null }] });

    expect(result.rows).toEqual([rows[0]]);
  });

  test("reuses the previous metric context when only toolbar choices change", () => {
    const rows = [leaf({ country: "US" })];
    const first = selectReportRows({ ...base, rangeRows: rows, allRows: rows });

    const sameFee = selectReportRows({ ...base, rangeRows: rows, allRows: rows, status: "running", previousCtx: first.ctx });
    const newFee = selectReportRows({ ...base, rangeRows: rows, allRows: rows, storeFeePct: 15, previousCtx: first.ctx });

    expect(sameFee.ctx).toBe(first.ctx);
    expect(newFee.ctx).not.toBe(first.ctx);
  });
});
