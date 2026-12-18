// Additive accumulator: everything a group row needs, built by summing leaves (docs/PLAN.md "accumulator cộng được").
// Summing never averages ratios: metrics are derived from the sums afterwards (src/config/metrics.ts).
// Stored as one Float64Array (column sums, then 5 mature sums per milestone) because objects with ~50 dynamic keys
// were 4× too slow for 20,000 leaves. Accumulators are never modified after creation.
import { COHORT_MILESTONES, SUM_COLUMNS, type CohortMilestone, type SumColumn } from "../data/columns";
import type { LeafRow, Yyyymmdd } from "../data/types";
import { daysBetween } from "../data/yyyymmdd";

/** Sums over leaves old enough for one milestone (cohort_age ≥ n). */
export interface MatureSums {
  readonly installs: number;
  readonly costs: number;
  readonly adRev: number;
  readonly iapRev: number;
  readonly users: number;
}

export interface Accumulator {
  /** Layout: SUM_COLUMNS (IAP net of store fee), then [installs, costs, adRev, iapRev, users] per milestone. */
  readonly values: Readonly<Float64Array>;
  /** Distinct dates with rows, for DAU = Σdau / days. */
  readonly dates: ReadonlySet<Yyyymmdd>;
}

export interface MetricContext {
  /** Share of IAP revenue kept by the store, 0–100. */
  readonly storeFeePct: number;
  /** Last date of the loaded data; ages cohorts whose cohort_age is blank (OPEN-QUESTIONS #17). */
  readonly lastDataDate: Yyyymmdd;
  /** false only to compare single leaves with Databuckets' own ratios (golden test). Default true. */
  readonly applyMaturity?: boolean;
}

const MATURE_FIELDS = 5;
const SUM_COUNT = SUM_COLUMNS.length;
const LENGTH = SUM_COUNT + COHORT_MILESTONES.length * MATURE_FIELDS;
const SUM_INDEX = new Map<SumColumn, number>(SUM_COLUMNS.map((c, i) => [c, i]));
const MILESTONE_INDEX = new Map<CohortMilestone, number>(COHORT_MILESTONES.map((n, i) => [n, SUM_COUNT + i * MATURE_FIELDS]));
const IAP_COLUMNS: ReadonlySet<SumColumn> = new Set([...COHORT_MILESTONES.map((n) => `IAP_rev_D${n}` as const), "acc_iap_rev", "iap_rev"]);
const IS_IAP = SUM_COLUMNS.map((c) => IAP_COLUMNS.has(c));
/** For each milestone: indexes of [install_att, costs, Ad_rev_Dn, IAP_rev_Dn, users_Dn] in SUM_COLUMNS. */
const MATURE_SOURCES = COHORT_MILESTONES.map((n) =>
  (["install_att", "costs", `Ad_rev_D${n}`, `IAP_rev_D${n}`, `users_D${n}`] as const).map((c) => SUM_COLUMNS.indexOf(c)),
);
const MAX_FEE_PCT = 100;

export const sumOf = (acc: Accumulator, column: SumColumn): number => acc.values[SUM_INDEX.get(column)!]!;

export function matureOf(acc: Accumulator, n: CohortMilestone): MatureSums {
  const at = MILESTONE_INDEX.get(n)!;
  const v = acc.values;
  return { installs: v[at]!, costs: v[at + 1]!, adRev: v[at + 2]!, iapRev: v[at + 3]!, users: v[at + 4]! };
}

export function cohortAge(row: LeafRow, lastDataDate: Yyyymmdd): number {
  return row.cohort_age ?? Math.max(0, daysBetween(row.date, lastDataDate));
}

function feeMultiplier(storeFeePct: number): number {
  if (!Number.isFinite(storeFeePct) || storeFeePct < 0 || storeFeePct > MAX_FEE_PCT) {
    throw new RangeError(`store fee must be between 0 and ${MAX_FEE_PCT}, got ${storeFeePct}`);
  }
  return 1 - storeFeePct / MAX_FEE_PCT;
}

export function leafAccumulator(row: LeafRow, ctx: MetricContext): Accumulator {
  const keep = feeMultiplier(ctx.storeFeePct);
  const values = new Float64Array(LENGTH);
  for (let i = 0; i < SUM_COUNT; i++) {
    const raw = row[SUM_COLUMNS[i]!];
    values[i] = IS_IAP[i] ? raw * keep : raw;
  }
  const age = ctx.applyMaturity === false ? Number.POSITIVE_INFINITY : cohortAge(row, ctx.lastDataDate);
  COHORT_MILESTONES.forEach((n, m) => {
    if (age < n) return;
    const at = SUM_COUNT + m * MATURE_FIELDS;
    MATURE_SOURCES[m]!.forEach((source, f) => {
      values[at + f] = values[source]!;
    });
  });
  return { values, dates: new Set([row.date]) };
}

/** Sums any number of accumulators into a new one. Inputs are not modified. */
export function sumAccumulators(accs: readonly Accumulator[]): Accumulator {
  const values = new Float64Array(LENGTH);
  const dates = new Set<Yyyymmdd>();
  for (const acc of accs) {
    const v = acc.values;
    for (let i = 0; i < LENGTH; i++) values[i] = values[i]! + v[i]!;
    for (const date of acc.dates) dates.add(date);
  }
  return { values, dates };
}
