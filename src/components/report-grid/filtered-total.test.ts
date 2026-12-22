import { describe, expect, test } from "vitest";
import { AVAILABLE_METRICS } from "@/config/metrics";
import { leaf } from "../../../tests/fixtures/leaf.ts";
import { cachedLeaf } from "@/lib/metrics/aggregate";
import { filteredTotal, sameTotal, type FilteredNode } from "./filtered-total";
import { groupAgg } from "./grid-model";

const CTX = { storeFeePct: 0, lastDataDate: 20261217 };
const A = leaf({ network: "applovin", costs: 100, install_adnetwork: 10 });
const B = leaf({ network: "unity", costs: 60, install_adnetwork: 30 });
const C = leaf({ network: "unity", campaign: "C2", costs: 40, install_adnetwork: 10 });

const group = (level: number, ...rows: (typeof A)[]): FilteredNode => ({
  level,
  group: true,
  aggData: groupAgg(rows.map((row) => cachedLeaf(row, CTX)), AVAILABLE_METRICS),
});
const visitAll = (nodes: FilteredNode[]) => (visit: (node: FilteredNode) => void) => nodes.forEach(visit);
const total = (nodes: FilteredNode[]) => filteredTotal(visitAll(nodes), CTX, AVAILABLE_METRICS);

describe("filteredTotal", () => {
  test("sums the top-level groups the filter kept, then divides", () => {
    const kept = total([group(0, A)]);
    const both = total([group(0, A), group(0, B, C)]);

    expect(kept.spend).toBe(100);
    expect(both.spend).toBe(200);
    // A ratio is worked out from the sums (200 / 50), never averaged over the rows (10, 2.5).
    expect(both.ecpi).toBeCloseTo(4, 10);
  });

  test("counts each leaf once: deeper groups and the Total row itself are left out", () => {
    const nodes = [group(0, B, C), group(1, B), group(1, C), { level: -1, group: true, footer: true, aggData: group(0, A, B, C).aggData }];

    expect(total(nodes).spend).toBe(100);
  });

  test("reads leaves directly when the table has no Row Groups", () => {
    expect(total([{ level: 0, data: A }, { level: 0, data: B }]).spend).toBe(160);
  });

  test("a filter that keeps nothing gives a Total of zero cost", () => {
    expect(total([]).spend).toBe(0);
  });
});

describe("sameTotal", () => {
  test("tells an unchanged Total from a changed or missing one", () => {
    const one = total([group(0, A)]);

    expect(sameTotal(one, total([group(0, A)]))).toBe(true);
    expect(sameTotal(one, total([group(0, A), group(0, B)]))).toBe(false);
    expect(sameTotal(undefined, one)).toBe(false);
  });
});
