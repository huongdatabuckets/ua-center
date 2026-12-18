// Form filters (docs/SPEC.md "Filters"): dimension equals / not equal on leaves, metric between on the top
// grouping level, campaign status. Several lines are ANDed. All functions return new arrays.
import { METRIC_BY_ID } from "@/config/metrics";
import type { DimensionColumn } from "../data/columns";
import type { LeafRow, Yyyymmdd } from "../data/types";
import type { MetricContext } from "./accumulator";
import { aggregateRows, groupRowsBy, type GroupDimension } from "./aggregate";
import { campaignKey, campaignStatuses, type CampaignStatus } from "./campaign-status";
import { metricValue } from "./derive";

export interface DimensionFilter {
  readonly dimension: DimensionColumn;
  readonly op: "equals" | "notEqual";
  readonly values: readonly string[];
}

export interface MetricFilter {
  readonly metricId: string;
  readonly min: number | null;
  readonly max: number | null;
}

export type StatusFilter = "all" | CampaignStatus;

export function applyDimensionFilters(rows: readonly LeafRow[], filters: readonly DimensionFilter[]): LeafRow[] {
  const active = filters
    .filter((f) => f.values.length > 0)
    .map((f) => ({ ...f, set: new Set(f.values) }));
  return rows.filter((row) => active.every((f) => f.set.has(row[f.dimension]) === (f.op === "equals")));
}

const withinBounds = (value: number | null, { min, max }: MetricFilter) =>
  value !== null && (min === null || value >= min) && (max === null || value <= max);

/** Keeps whole top-level groups (by `topLevel`) whose aggregated metric passes every bounded filter. */
export function applyMetricFilters(
  rows: readonly LeafRow[],
  topLevel: GroupDimension,
  filters: readonly MetricFilter[],
  ctx: MetricContext,
): LeafRow[] {
  const active = filters.filter((f) => f.min !== null || f.max !== null);
  for (const f of active) {
    if (!METRIC_BY_ID.has(f.metricId)) throw new Error(`unknown metric "${f.metricId}" in filter`);
  }
  if (active.length === 0) return [...rows];

  const kept = new Set<string | number>();
  for (const [key, groupRows] of groupRowsBy(rows, topLevel)) {
    const acc = aggregateRows(groupRows, ctx);
    if (active.every((f) => withinBounds(metricValue(f.metricId, acc), f))) kept.add(key);
  }
  return rows.filter((row) => kept.has(row[topLevel]));
}

export function applyStatusFilter(rows: readonly LeafRow[], status: StatusFilter, lastDataDate: Yyyymmdd): LeafRow[] {
  if (status === "all") return [...rows];
  const statuses = campaignStatuses(rows, lastDataDate);
  return rows.filter((row) => statuses.get(campaignKey(row.network, row.campaign)) === status);
}
