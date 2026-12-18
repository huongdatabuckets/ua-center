// What the loaded data covers: date bounds for the Date Range picker and the values offered in "Enter filters".
import { DIMENSION_COLUMNS, type DimensionColumn } from "./columns";
import type { LeafRow, Yyyymmdd } from "./types";
import { shiftDays } from "./yyyymmdd";

export interface DataExtent {
  readonly first: Yyyymmdd;
  readonly last: Yyyymmdd;
  readonly values: Readonly<Record<DimensionColumn, readonly string[]>>;
}

/** docs/SPEC.md "Date Range": default to the last 8 days with data. */
const DEFAULT_RANGE_DAYS = 8;

export function dataExtent(rows: readonly LeafRow[]): DataExtent | null {
  if (rows.length === 0) return null;
  const dates = rows.map((r) => r.date);
  const distinct = (dimension: DimensionColumn) => [...new Set(rows.map((r) => r[dimension]))].sort((a, b) => a.localeCompare(b));
  return {
    first: Math.min(...dates),
    last: Math.max(...dates),
    values: Object.fromEntries(DIMENSION_COLUMNS.map((d) => [d, distinct(d)])) as Record<DimensionColumn, string[]>,
  };
}

export function defaultDateRange(extent: DataExtent): { from: Yyyymmdd; to: Yyyymmdd } {
  return { from: Math.max(extent.first, shiftDays(extent.last, 1 - DEFAULT_RANGE_DAYS)), to: extent.last };
}
