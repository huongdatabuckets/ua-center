import { describe, expect, test } from "vitest";
import { leaf } from "../../../tests/fixtures/leaf.ts";
import type { MetricContext } from "./accumulator";
import { applyDimensionFilters, applyMetricFilters, applyStatusFilter } from "./filters";

const CTX: MetricContext = { storeFeePct: 0, lastDataDate: 20261217 };
const ROWS = [
  leaf({ network: "applovin", campaign: "A1", country: "US", costs: 100, date: 20261217 }),
  leaf({ network: "applovin", campaign: "A1", country: "DE", costs: 50, date: 20261216 }),
  leaf({ network: "applovin", campaign: "A2", country: "US", costs: 0, date: 20261217 }),
  leaf({ network: "unity", campaign: "U1", country: "US", costs: 20, date: 20261217 }),
  leaf({ network: "organic", campaign: "none", country: "US", install_att: 30, date: 20261217 }),
];

describe("applyDimensionFilters", () => {
  test("equals keeps any of the values", () => {
    const rows = applyDimensionFilters(ROWS, [{ dimension: "network", op: "equals", values: ["unity", "organic"] }]);
    expect(rows.map((r) => r.network)).toEqual(["unity", "organic"]);
  });

  test("not equal drops all of the values", () => {
    const rows = applyDimensionFilters(ROWS, [{ dimension: "country", op: "notEqual", values: ["US"] }]);
    expect(rows).toEqual([ROWS[1]]);
  });

  test("several lines are ANDed", () => {
    const rows = applyDimensionFilters(ROWS, [
      { dimension: "network", op: "equals", values: ["applovin"] },
      { dimension: "country", op: "equals", values: ["US"] },
    ]);
    expect(rows.map((r) => r.campaign)).toEqual(["A1", "A2"]);
  });

  test("a line without values is ignored", () => {
    expect(applyDimensionFilters(ROWS, [{ dimension: "network", op: "equals", values: [] }])).toHaveLength(ROWS.length);
  });
});

describe("applyMetricFilters (on the top grouping level)", () => {
  test("keeps whole top-level groups whose aggregated metric is within [min, max]", () => {
    const rows = applyMetricFilters(ROWS, "network", [{ metricId: "spend", min: 100, max: 200 }], CTX);
    expect(new Set(rows.map((r) => r.network))).toEqual(new Set(["applovin"]));
    expect(rows).toHaveLength(3);
  });

  test("an open bound means no limit on that side", () => {
    const rows = applyMetricFilters(ROWS, "network", [{ metricId: "spend", min: null, max: 25 }], CTX);
    expect(new Set(rows.map((r) => r.network))).toEqual(new Set(["unity", "organic"]));
  });

  test("a blank metric value fails any bounded filter", () => {
    const rows = applyMetricFilters(ROWS, "network", [{ metricId: "attecpi", min: 0, max: null }], CTX);
    expect(rows.some((r) => r.network === "applovin")).toBe(false);
  });

  test("the top level follows the current grouping", () => {
    const rows = applyMetricFilters(ROWS, "country", [{ metricId: "spend", min: 100, max: null }], CTX);
    expect(new Set(rows.map((r) => r.country))).toEqual(new Set(["US"]));
  });

  test("filters with no bounds are ignored; unknown metrics are rejected", () => {
    expect(applyMetricFilters(ROWS, "network", [{ metricId: "spend", min: null, max: null }], CTX)).toHaveLength(ROWS.length);
    expect(() => applyMetricFilters(ROWS, "network", [{ metricId: "nope", min: 1, max: null }], CTX)).toThrow(/nope/);
  });
});

describe("applyStatusFilter", () => {
  test("'all' keeps everything; otherwise keeps rows of campaigns with that status", () => {
    expect(applyStatusFilter(ROWS, "all", 20261217)).toHaveLength(ROWS.length);
    expect(applyStatusFilter(ROWS, "running", 20261217).map((r) => r.campaign)).toEqual(["A1", "A1", "U1"]);
    expect(applyStatusFilter(ROWS, "unknown", 20261217).map((r) => r.campaign)).toEqual(["A2", "none"]);
    expect(applyStatusFilter(ROWS, "notRunning", 20261217)).toEqual([]);
  });
});
