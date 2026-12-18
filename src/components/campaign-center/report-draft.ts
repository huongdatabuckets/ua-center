// The form's working copy. Edits stay here until "Run Report" turns the draft into a ReportQuery
// (docs/SPEC.md "Đổi form không tự chạy"). Incomplete filter lines are kept on screen but not run.
import type { DimensionColumn } from "@/lib/data/columns";
import type { Yyyymmdd } from "@/lib/data/types";
import { DEFAULT_TEMPLATE } from "@/config/templates";
import type { ReportQuery } from "@/lib/url-state/codec";

export interface DimensionLine {
  readonly dimension: DimensionColumn | null;
  readonly op: "equals" | "notEqual";
  readonly values: readonly string[];
}

export interface MetricLine {
  readonly metricId: string | null;
  readonly min: number | null;
  readonly max: number | null;
}

export interface ReportDraft {
  readonly templateId: string;
  readonly from: Yyyymmdd | null;
  readonly to: Yyyymmdd | null;
  readonly storeFeePct: number;
  readonly dimensionLines: readonly DimensionLine[];
  readonly metricLines: readonly MetricLine[];
}

export const EMPTY_DIMENSION_LINE: DimensionLine = { dimension: null, op: "equals", values: [] };
export const EMPTY_METRIC_LINE: MetricLine = { metricId: null, min: null, max: null };

const orEmpty = <T>(lines: readonly T[], empty: T): readonly T[] => (lines.length > 0 ? lines : [empty]);

export function draftFromQuery(
  query: ReportQuery | null,
  defaultRange: { from: Yyyymmdd; to: Yyyymmdd } | null,
): ReportDraft {
  if (!query) {
    return {
      templateId: DEFAULT_TEMPLATE.id,
      from: defaultRange?.from ?? null,
      to: defaultRange?.to ?? null,
      storeFeePct: 0,
      dimensionLines: [EMPTY_DIMENSION_LINE],
      metricLines: [EMPTY_METRIC_LINE],
    };
  }
  return {
    templateId: query.templateId,
    from: query.from,
    to: query.to,
    storeFeePct: query.storeFeePct,
    dimensionLines: orEmpty(query.dimensionFilters, EMPTY_DIMENSION_LINE),
    metricLines: orEmpty(query.metricFilters, EMPTY_METRIC_LINE),
  };
}

export function queryFromDraft(draft: ReportDraft): ReportQuery | null {
  if (draft.from === null || draft.to === null) return null;
  return {
    templateId: draft.templateId,
    from: draft.from,
    to: draft.to,
    storeFeePct: draft.storeFeePct,
    dimensionFilters: draft.dimensionLines.flatMap((line) =>
      line.dimension && line.values.length > 0 ? [{ dimension: line.dimension, op: line.op, values: line.values }] : [],
    ),
    metricFilters: draft.metricLines.flatMap((line) =>
      line.metricId && (line.min !== null || line.max !== null) ? [{ metricId: line.metricId, min: line.min, max: line.max }] : [],
    ),
  };
}

export const replaceAt = <T>(list: readonly T[], index: number, item: T): T[] => list.map((old, i) => (i === index ? item : old));

export const insertAfter = <T>(list: readonly T[], index: number, item: T): T[] => [
  ...list.slice(0, index + 1),
  item,
  ...list.slice(index + 1),
];

/** Removes one line; the list never becomes empty, so the form always shows a line to fill in. */
export const removeAt = <T>(list: readonly T[], index: number, empty: T): T[] => {
  const rest = list.filter((_, i) => i !== index);
  return rest.length > 0 ? rest : [empty];
};
