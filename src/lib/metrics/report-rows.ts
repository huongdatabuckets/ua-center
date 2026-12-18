// Leaf rows behind one report: dimension filters, campaign status and metric filters, in that order
// (docs/SPEC.md "Filters", "Thanh công cụ"). Equals filters also go to DataSource.load so Phase 2 can push them
// into the Databuckets query; the browser applies every filter again, so the result does not depend on that.
import { DIMENSION_COLUMNS } from "../data/columns";
import type { LeafRow, LoadParams, Yyyymmdd } from "../data/types";
import type { MetricContext } from "./accumulator";
import type { GroupDimension } from "./aggregate";
import { campaignKey, campaignStatuses, type CampaignStatus } from "./campaign-status";
import { applyDimensionFilters, applyMetricFilters, type DimensionFilter, type MetricFilter, type StatusFilter } from "./filters";

export function toLoadParams(range: { from: Yyyymmdd; to: Yyyymmdd }, filters: readonly DimensionFilter[]): LoadParams {
  const lists = DIMENSION_COLUMNS.flatMap((dimension) => {
    const equals = filters.filter((f) => f.dimension === dimension && f.op === "equals" && f.values.length > 0);
    return equals.length === 1 ? [[dimension, [...equals[0]!.values]] as const] : [];
  });
  return { from: range.from, to: range.to, ...Object.fromEntries(lists) };
}

export interface ReportRowsInput {
  /** Rows of the date range, as DataSource.load returned them. */
  readonly rangeRows: readonly LeafRow[];
  /** Every loaded row of the game: campaign status looks at the last data date (OPEN-QUESTIONS #13). */
  readonly allRows: readonly LeafRow[];
  readonly lastDataDate: Yyyymmdd;
  readonly storeFeePct: number;
  readonly dimensionFilters: readonly DimensionFilter[];
  readonly metricFilters: readonly MetricFilter[];
  readonly status: StatusFilter;
  /** Top row-group level: metric filters keep whole groups of it. Undefined (no grouping) = each leaf alone. */
  readonly topLevel: GroupDimension | undefined;
  /**
   * The context of the previous report, reused when store fee and last data date are unchanged: leaf accumulators
   * are cached per context, so a toolbar change then costs no recomputation.
   */
  readonly previousCtx?: MetricContext;
}

export interface ReportRows {
  readonly rows: readonly LeafRow[];
  readonly ctx: MetricContext;
  readonly statuses: ReadonlyMap<string, CampaignStatus>;
}

export function selectReportRows(input: ReportRowsInput): ReportRows {
  const { previousCtx } = input;
  const ctx: MetricContext =
    previousCtx && previousCtx.storeFeePct === input.storeFeePct && previousCtx.lastDataDate === input.lastDataDate && !previousCtx.applyMaturity
      ? previousCtx
      : { storeFeePct: input.storeFeePct, lastDataDate: input.lastDataDate };
  const statuses = campaignStatuses(input.allRows, input.lastDataDate);
  const byDimension = applyDimensionFilters(input.rangeRows, input.dimensionFilters);
  const byStatus =
    input.status === "all"
      ? byDimension
      : byDimension.filter((row) => statuses.get(campaignKey(row.network, row.campaign)) === input.status);
  const { topLevel, metricFilters } = input;
  const rows = topLevel
    ? applyMetricFilters(byStatus, topLevel, metricFilters, ctx)
    : byStatus.filter((row) => applyMetricFilters([row], "date", metricFilters, ctx).length > 0);
  return { rows, ctx, statuses };
}
