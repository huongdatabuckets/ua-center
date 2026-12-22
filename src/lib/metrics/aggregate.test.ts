import { describe, expect, test } from "vitest";
import { makeLargeSyntheticLeaves } from "../../../tests/fixtures/synthetic.ts";
import { leaf } from "../../../tests/fixtures/leaf.ts";
import { toLeafRow } from "../data/to-leaf-row";
import { cohortAge, leafAccumulator, matureOf, sumAccumulators, sumOf, type MetricContext } from "./accumulator";
import { aggregateRows, groupRowsBy } from "./aggregate";
import { metricValue } from "./derive";

const CTX: MetricContext = { storeFeePct: 0, lastDataDate: 20261217 };
/** Budget for 20,000 leaves; coverage instrumentation (npm run test:coverage) slows code ~2–3×, so it gets more. */
const GROUPING_BUDGET_MS = process.env.VITEST_COVERAGE ? 600 : 200;
const value = (id: string, rows: Parameters<typeof aggregateRows>[0], ctx = CTX) =>
  metricValue(id, aggregateRows(rows, ctx));
const setsAsArrays = (_key: string, v: unknown) => (v instanceof Set ? [...v] : v instanceof Float64Array ? [...v] : v);

describe("totals", () => {
  test("Total of Cost, installs and accumulated revenue equals the column sums", () => {
    const rows = makeLargeSyntheticLeaves(7).slice(0, 2_000).map((r) => toLeafRow(r));
    const sum = (column: "costs" | "install_adnetwork" | "install_att" | "acc_ad_rev" | "acc_iap_rev") =>
      rows.reduce((total, r) => total + r[column], 0);

    expect(value("spend", rows)).toBeCloseTo(sum("costs"), 6);
    expect(value("installs", rows)).toBeCloseTo(sum("install_adnetwork"), 6);
    expect(value("attinstalls", rows)).toBeCloseTo(sum("install_att"), 6);
    expect(value("adrevenue", rows)).toBeCloseTo(sum("acc_ad_rev"), 6);
    expect(value("iaprevenue", rows)).toBeCloseTo(sum("acc_iap_rev"), 6);
  });

  test("a parent ratio is recomputed from sums, not the mean of child ratios", () => {
    const a = leaf({ campaign: "A", costs: 100, install_att: 50 }); // eCPI 2
    const b = leaf({ campaign: "B", costs: 30, install_att: 10 }); // eCPI 3

    const parent = value("attecpi", [a, b]);

    expect(parent).toBeCloseTo(130 / 60, 12);
    expect(parent).not.toBeCloseTo((2 + 3) / 2, 3);
  });

  test("division by zero gives null; zero over a positive denominator gives 0", () => {
    expect(value("attecpi", [leaf({ costs: 10 })])).toBeNull();
    expect(value("d0roas", [leaf({ install_att: 5 })])).toBeNull();
    expect(value("d0ltv", [leaf({ install_att: 5 })])).toBe(0);
  });

  test("DAU is the sum of user-days over the number of distinct days; RPDAU uses user-days", () => {
    const rows = [
      leaf({ date: 20261216, campaign: "A", dau: 100, ad_rev: 10 }),
      leaf({ date: 20261216, campaign: "B", dau: 50, ad_rev: 5 }),
      leaf({ date: 20261217, campaign: "A", dau: 90, ad_rev: 9 }),
    ];

    expect(value("activeusers", rows)).toBe(240 / 2);
    expect(value("rpdau", rows)).toBeCloseTo(24 / 240, 12);
  });
});

describe("cohort maturity", () => {
  const young = leaf({ campaign: "young", cohort_age: 3, install_att: 100, costs: 200, Ad_rev_D7: 40, IAP_rev_D7: 10 });
  const old = leaf({ campaign: "old", cohort_age: 10, install_att: 50, costs: 100, Ad_rev_D7: 60, IAP_rev_D7: 15, users_D7: 5 });

  test("D7 metrics use only cohorts aged ≥ 7, numerator and denominator alike", () => {
    expect(value("d7ltv", [young, old])).toBeCloseTo(75 / 50, 12);
    expect(value("d7roas", [young, old])).toBeCloseTo((100 * 75) / 100, 12);
    expect(value("d7", [young, old])).toBeCloseTo((100 * 5) / 50, 12);
    expect(value("d7adltv", [young, old])).toBeCloseTo(60 / 50, 12);
    expect(value("d7iapltv", [young, old])).toBeCloseTo(15 / 50, 12);
  });

  test("non-cohort metrics still use every row", () => {
    expect(value("attinstalls", [young, old])).toBe(150);
    expect(value("spend", [young, old])).toBe(300);
  });

  test("age n − 1 is excluded and age n included", () => {
    const at = (age: number) => leaf({ cohort_age: age, install_att: 10, Ad_rev_D7: 5 });
    expect(value("d7ltv", [at(6)])).toBeNull();
    expect(value("d7ltv", [at(7)])).toBeCloseTo(0.5, 12);
  });

  test("no mature cohort → blank", () => {
    expect(value("d7ltv", [young])).toBeNull();
    expect(value("d7roas", [young])).toBeNull();
    expect(value("d14", [young, old])).toBeNull();
  });

  test("a blank cohort_age falls back to days from the row date to the last data date", () => {
    expect(cohortAge(leaf({ cohort_age: null, date: 20261210 }), 20261217)).toBe(7);
    expect(cohortAge(leaf({ cohort_age: 4, date: 20261210 }), 20261217)).toBe(4);
    expect(cohortAge(leaf({ cohort_age: null, date: 20261219 }), 20261217)).toBe(0);
  });

  test("applyMaturity: false reproduces the per-leaf Databuckets ratios", () => {
    const acc = leafAccumulator(young, { ...CTX, applyMaturity: false });
    expect(metricValue("d7ltv", acc)).toBeCloseTo(50 / 100, 12);
  });
});

describe("store fee", () => {
  const row = leaf({
    install_att: 10, costs: 20, Ad_rev_D0: 4, IAP_rev_D0: 6, acc_ad_rev: 7, acc_iap_rev: 100,
    iap_rev: 50, ad_rev: 30, dau: 10, cohort_paid_users: 2,
  });
  const fee = { ...CTX, storeFeePct: 15 };

  test("15% fee lowers every IAP figure by 15% and leaves ad revenue alone", () => {
    expect(value("iaprevenue", [row], fee)).toBeCloseTo(85, 12);
    expect(value("mediaprevenue", [row], fee)).toBeCloseTo(42.5, 12);
    expect(value("d0ltv", [row], fee)).toBeCloseTo((4 + 6 * 0.85) / 10, 12);
    expect(value("arppu", [row], fee)).toBeCloseTo(85 / 2, 12);
    expect(value("iaprpdau", [row], fee)).toBeCloseTo(42.5 / 10, 12);
    expect(value("adrevenue", [row], fee)).toBe(7);
    expect(value("medadrevenue", [row], fee)).toBe(30);
  });

  test.each([-1, 101, Number.NaN])("rejects a fee of %s", (storeFeePct) => {
    expect(() => leafAccumulator(row, { ...CTX, storeFeePct })).toThrow(/fee/);
  });
});

describe("sumAccumulators", () => {
  const rows = makeLargeSyntheticLeaves(3).slice(0, 30).map((r) => toLeafRow(r));
  const accs = rows.map((r) => leafAccumulator(r, CTX));

  test("is associative: summing partial sums gives the same result", () => {
    const whole = sumAccumulators(accs);
    const parts = sumAccumulators([sumAccumulators(accs.slice(0, 11)), sumAccumulators(accs.slice(11))]);

    expect(sumOf(parts, "costs")).toBeCloseTo(sumOf(whole, "costs"), 9);
    expect(matureOf(parts, 7).adRev).toBeCloseTo(matureOf(whole, 7).adRev, 9);
    expect([...parts.dates].sort()).toEqual([...whole.dates].sort());
  });

  test("does not modify its inputs", () => {
    const before = JSON.stringify(accs.slice(0, 3), setsAsArrays);
    sumAccumulators(accs.slice(0, 3));
    expect(JSON.stringify(accs.slice(0, 3), setsAsArrays)).toBe(before);
  });

  test("an empty list gives an empty accumulator", () => {
    const empty = sumAccumulators([]);
    expect(sumOf(empty, "costs")).toBe(0);
    expect(empty.dates.size).toBe(0);
    expect(metricValue("activeusers", empty)).toBeNull();
  });
});

describe("groupRowsBy", () => {
  test("keeps first-seen order and puts each row in exactly one group", () => {
    const rows = [leaf({ network: "unity" }), leaf({ network: "applovin" }), leaf({ network: "unity", date: 20261216 })];
    const groups = groupRowsBy(rows, "network");

    expect([...groups.keys()]).toEqual(["unity", "applovin"]);
    expect(groups.get("unity")).toHaveLength(2);
  });
});

test("20,000 leaves grouped on four levels in under 200 ms", () => {
  const rows = makeLargeSyntheticLeaves(1).map((r) => toLeafRow(r));
  const started = performance.now();

  for (const byNetwork of groupRowsBy(rows, "network").values()) {
    aggregateRows(byNetwork, CTX);
    for (const byCampaign of groupRowsBy(byNetwork, "campaign").values()) {
      aggregateRows(byCampaign, CTX);
      for (const byCountry of groupRowsBy(byCampaign, "country").values()) aggregateRows(byCountry, CTX);
    }
  }
  aggregateRows(rows, CTX);

  expect(rows.length).toBeGreaterThanOrEqual(20_000);
  // Timed only on request (npm run test:perf): on a busy machine the clock says nothing about the code.
  if (process.env.PERF_BUDGET === "1") expect(performance.now() - started).toBeLessThan(GROUPING_BUDGET_MS);
});
