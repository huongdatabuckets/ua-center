import Papa from "papaparse";
import { describe, expect, test } from "vitest";
import {
  COHORT_MILESTONES,
  LEAF_COLUMNS,
  makeLargeSyntheticLeaves,
  makeSyntheticLeaves,
  toCsv,
  type SyntheticOptions,
} from "./synthetic.ts";

const SMALL: SyntheticOptions = {
  seed: 42,
  lastDate: 20261217,
  days: 5,
  networks: [
    { network: "applovin", campaigns: ["AL_US_ROAS", "AL_T1_CPI"] },
    { network: "organic", campaigns: ["none"] },
  ],
  countries: ["US", "UK"],
};

describe("makeSyntheticLeaves", () => {
  test("is deterministic for the same seed", () => {
    expect(makeSyntheticLeaves(SMALL)).toEqual(makeSyntheticLeaves(SMALL));
  });

  test("differs for another seed", () => {
    expect(makeSyntheticLeaves({ ...SMALL, seed: 7 })).not.toEqual(makeSyntheticLeaves(SMALL));
  });

  test("emits one row per network × campaign × country × date with a unique key", () => {
    const rows = makeSyntheticLeaves(SMALL);
    const keys = new Set(rows.map((r) => `${r.network}:${r.campaign}:${r.country}:${r.date}`));

    expect(rows).toHaveLength(3 * 2 * 5);
    expect(keys.size).toBe(rows.length);
  });

  test("has every leaf column", () => {
    const [first] = makeSyntheticLeaves(SMALL);
    expect(Object.keys(first!).sort()).toEqual([...LEAF_COLUMNS].sort());
  });

  test("cohort_age counts days from the install date to the last data date", () => {
    const rows = makeSyntheticLeaves(SMALL);
    const ages = new Map(rows.map((r) => [r.date, r.cohort_age]));

    expect(ages.get(20261217)).toBe(0);
    expect(ages.get(20261213)).toBe(4);
  });

  test("keeps cohort values consistent: revenue never drops with n, users never exceed installs", () => {
    for (const r of makeSyntheticLeaves(SMALL)) {
      for (let i = 1; i < COHORT_MILESTONES.length; i++) {
        const prev = COHORT_MILESTONES[i - 1]!;
        const n = COHORT_MILESTONES[i]!;
        expect(r[`Ad_rev_D${n}`]).toBeGreaterThanOrEqual(r[`Ad_rev_D${prev}`] as number);
        expect(r[`IAP_rev_D${n}`]).toBeGreaterThanOrEqual(r[`IAP_rev_D${prev}`] as number);
      }
      for (const n of COHORT_MILESTONES) {
        expect(r[`users_D${n}`]).toBeLessThanOrEqual(r.install_att as number);
        if (n > (r.cohort_age as number)) expect(r[`users_D${n}`]).toBe(0);
      }
    }
  });

  test("organic rows carry no cost, impressions or clicks", () => {
    const organic = makeSyntheticLeaves(SMALL).filter((r) => r.network === "organic");

    expect(organic.length).toBeGreaterThan(0);
    for (const r of organic) {
      expect([r.costs, r.impressions, r.clicks, r.install_adnetwork]).toEqual([0, 0, 0, 0]);
    }
  });
});

describe("makeLargeSyntheticLeaves", () => {
  test("produces at least 20,000 leaf rows quickly", () => {
    const start = performance.now();
    const rows = makeLargeSyntheticLeaves();
    const elapsed = performance.now() - start;

    expect(rows.length).toBeGreaterThanOrEqual(20_000);
    // Timed only on request (npm run test:perf): on a busy machine the clock says nothing about the code.
    if (process.env.PERF_BUDGET === "1") expect(elapsed).toBeLessThan(2_000);
  });
});

describe("toCsv", () => {
  test("round-trips through papaparse with the header in LEAF_COLUMNS order", () => {
    const rows = makeSyntheticLeaves(SMALL);

    const parsed = Papa.parse<Record<string, string>>(toCsv(rows), { header: true, skipEmptyLines: true });

    expect(parsed.errors).toEqual([]);
    expect(parsed.meta.fields).toEqual([...LEAF_COLUMNS]);
    expect(parsed.data).toHaveLength(rows.length);
    expect(Number(parsed.data[0]!.costs)).toBeCloseTo(rows[0]!.costs as number, 6);
  });
});
