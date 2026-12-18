// One normalizer for leaf rows, whether they come from a CSV (cells are strings) or the Databuckets API (numbers).
import { DIMENSION_COLUMNS, findMissingColumns, SUM_COLUMNS, type SumColumn } from "./columns";
import { DataLoadError, type LeafRow } from "./types";
import { parseYyyymmdd } from "./yyyymmdd";

export type RawRecord = Readonly<Record<string, unknown>>;

const isBlank = (value: unknown): boolean =>
  value === null || value === undefined || (typeof value === "string" && value.trim() === "");

function invalid(where: string, column: string, value: unknown, expected: string): DataLoadError {
  const shown = typeof value === "string" ? `"${value}"` : JSON.stringify(value) ?? String(value);
  return new DataLoadError("INVALID_VALUE", `${where}: column "${column}" has ${shown}, expected ${expected}`);
}

/** Blank → null; otherwise a finite number or an error. */
function readNumber(value: unknown, where: string, column: string): number | null {
  if (isBlank(value)) return null;
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : Number.NaN;
  if (!Number.isFinite(parsed)) throw invalid(where, column, value, "a number");
  return parsed;
}

function readCohortAge(value: unknown, where: string): number | null {
  const age = readNumber(value, where, "cohort_age");
  if (age !== null && (!Number.isInteger(age) || age < 0)) throw invalid(where, "cohort_age", value, "a whole number ≥ 0");
  return age;
}

const readDimension = (value: unknown): string => (isBlank(value) ? "" : String(value).trim());

/**
 * Converts one record into a LeafRow. Blank numeric cells count as 0; blank cohort_age stays null.
 * Throws DataLoadError (MISSING_COLUMNS / INVALID_VALUE) naming `where` (file and row) and the column.
 */
export function toLeafRow(record: RawRecord, where = "row"): LeafRow {
  const missing = findMissingColumns(Object.keys(record));
  if (missing.length > 0) {
    throw new DataLoadError("MISSING_COLUMNS", `${where}: missing columns ${missing.join(", ")}`);
  }

  const date = parseYyyymmdd(record.date);
  if (date === null) throw invalid(where, "date", record.date, "a yyyymmdd date");

  const dimensions = Object.fromEntries(DIMENSION_COLUMNS.map((column) => [column, readDimension(record[column])]));
  const sums = Object.fromEntries(
    SUM_COLUMNS.map((column) => [column, readNumber(record[column], where, column) ?? 0]),
  ) as Record<SumColumn, number>;

  return {
    ...(dimensions as Pick<LeafRow, (typeof DIMENSION_COLUMNS)[number]>),
    date,
    ...sums,
    cohort_age: readCohortAge(record.cohort_age, where),
  };
}
