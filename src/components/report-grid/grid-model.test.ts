import { describe, expect, test } from "vitest";
import { METRIC_BY_ID } from "@/config/metrics";
import { cachedLeaf } from "@/lib/metrics/aggregate";
import { leaf } from "../../../tests/fixtures/leaf";
import {
  ACC,
  AUTO_GROUP_COL_ID,
  columnsFromState,
  groupAgg,
  metricColumnOrder,
  siblingMaxOf,
  sortFromState,
} from "./grid-model";

const CTX = { storeFeePct: 0, lastDataDate: 20261217 };
const LTV0 = METRIC_BY_ID.get("d0ltv")!;
const COST = METRIC_BY_ID.get("spend")!;

describe("groupAgg", () => {
  test("derives ratios from summed raw columns, never from the mean of child ratios", () => {
    const a = cachedLeaf(leaf({ install_att: 1, Ad_rev_D0: 10 }), CTX);
    const b = cachedLeaf(leaf({ install_att: 9, Ad_rev_D0: 0, country: "VN" }), CTX);

    const agg = groupAgg([a, b], [LTV0, COST]);

    expect(agg.d0ltv).toBe(1); // (10 + 0) / (1 + 9); the mean of child LTVs would be 5
    expect(agg.spend).toBe(0);
    expect(agg[ACC].values).toBeInstanceOf(Float64Array);
  });
});

describe("siblingMaxOf", () => {
  test("takes the largest value among siblings and caches it per sibling list and column", () => {
    const siblings = [{ v: 3 }, { v: null }, { v: 7 }];
    let calls = 0;
    const valueOf = (node: { v: number | null }) => {
      calls += 1;
      return node.v;
    };

    expect(siblingMaxOf(siblings, "spend", valueOf)).toBe(7);
    expect(siblingMaxOf(siblings, "spend", valueOf)).toBe(7);
    expect(calls).toBe(3);
    expect(siblingMaxOf([...siblings], "spend", valueOf)).toBe(7);
    expect(calls).toBe(6);
  });

  test("is null without positive values", () => {
    expect(siblingMaxOf([{ v: 0 }, { v: null }], "spend", (n) => n.v)).toBeNull();
  });
});

describe("column state", () => {
  const state = [
    { colId: AUTO_GROUP_COL_ID, hide: false, sort: "asc" as const, sortIndex: 1 },
    { colId: "network", hide: true, sort: null, sortIndex: null },
    { colId: "installs", hide: false, sort: null, sortIndex: null },
    { colId: "spend", hide: false, sort: "desc" as const, sortIndex: 0 },
    { colId: "d0ltv", hide: true, sort: null, sortIndex: null },
  ];

  test("sortFromState orders by sort index and names the group column", () => {
    expect(sortFromState(state)).toEqual([
      { colId: "spend", dir: "desc" },
      { colId: "group", dir: "asc" },
    ]);
  });

  test("columnsFromState lists shown metric columns in grid order, or null when that is the template", () => {
    const metricIds = new Set(["installs", "spend", "d0ltv"]);

    expect(columnsFromState(state, metricIds, ["spend", "installs"])).toEqual(["installs", "spend"]);
    expect(columnsFromState(state, metricIds, ["installs", "spend"])).toBeNull();
  });
});

describe("metricColumnOrder", () => {
  const all = ["spend", "installs", "d0ltv", "d2ltv"];

  test("template columns first and shown, every other column after them and hidden", () => {
    expect(metricColumnOrder(all, ["installs", "spend"], null)).toEqual([
      { id: "installs", hide: false },
      { id: "spend", hide: false },
      { id: "d0ltv", hide: true },
      { id: "d2ltv", hide: true },
    ]);
  });

  test("columns from the URL replace the template order", () => {
    expect(metricColumnOrder(all, ["installs", "spend"], ["d2ltv", "spend"])).toEqual([
      { id: "d2ltv", hide: false },
      { id: "spend", hide: false },
      { id: "installs", hide: true },
      { id: "d0ltv", hide: true },
    ]);
  });
});

test("siblingMaxOf keeps maxima apart per scope, so a new metric context is never served an old max", () => {
  const siblings = [{ v: 3 }];
  const before = siblingMaxOf(siblings, "spend", (n) => n.v, {});
  const after = siblingMaxOf(siblings, "spend", () => 9, {});

  expect([before, after]).toEqual([3, 9]);
});
