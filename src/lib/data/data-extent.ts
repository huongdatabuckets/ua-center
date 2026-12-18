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
  // A loop, not Math.min(...dates): spreading 100k+ values overflows the call stack.
  let first = rows[0]!.date;
  let last = first;
  for (const { date } of rows) {
    if (date < first) first = date;
    if (date > last) last = date;
  }
  // Blank values still group in the table but are not filter choices: an empty filter value is invalid everywhere.
  const distinct = (dimension: DimensionColumn) =>
    [...new Set(rows.map((r) => r[dimension]))].filter((value) => value !== "").sort((a, b) => a.localeCompare(b));
  return {
    first,
    last,
    values: Object.fromEntries(DIMENSION_COLUMNS.map((d) => [d, distinct(d)])) as Record<DimensionColumn, string[]>,
  };
}

export function defaultDateRange(extent: DataExtent): { from: Yyyymmdd; to: Yyyymmdd } {
  return { from: Math.max(extent.first, shiftDays(extent.last, 1 - DEFAULT_RANGE_DAYS)), to: extent.last };
}
