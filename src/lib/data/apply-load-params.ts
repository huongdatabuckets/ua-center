// Shared by every DataSource: checks LoadParams and applies them to leaf rows.
import { DIMENSION_COLUMNS } from "./columns";
import { DataLoadError, type LeafRow, type LoadParams } from "./types";
import { parseYyyymmdd } from "./yyyymmdd";

function readDate(value: unknown, name: "from" | "to") {
  const date = parseYyyymmdd(value);
  if (date === null) throw new DataLoadError("INVALID_PARAMS", `${name} must be a yyyymmdd date`);
  return date;
}

function readValueList(value: unknown, name: string): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new DataLoadError("INVALID_PARAMS", `${name} must be a list of values`);
  return value.map((item) => {
    if (typeof item !== "string" || item.trim() === "") {
      throw new DataLoadError("INVALID_PARAMS", `${name} values must be non-empty strings`);
    }
    return item;
  });
}

/** Validates untrusted params; returns a clean copy. Throws DataLoadError("INVALID_PARAMS"). */
export function validateLoadParams(input: Readonly<Record<string, unknown>>): LoadParams {
  const from = readDate(input.from, "from");
  const to = readDate(input.to, "to");
  if (from > to) throw new DataLoadError("INVALID_PARAMS", `from ${from} is after to ${to}`);

  const lists = Object.fromEntries(
    DIMENSION_COLUMNS.flatMap((column) => {
      const values = readValueList(input[column], column);
      return values === undefined ? [] : [[column, values]];
    }),
  );
  return { from, to, ...lists };
}

/** Date range inclusive at both ends; each dimension list keeps rows equal to any value; empty list = all. */
export function applyLoadParams(rows: readonly LeafRow[], params: LoadParams): LeafRow[] {
  const filters = DIMENSION_COLUMNS.flatMap((column) => {
    const values = params[column];
    return values && values.length > 0 ? [{ column, allowed: new Set(values) }] : [];
  });
  return rows.filter(
    (row) =>
      row.date >= params.from &&
      row.date <= params.to &&
      filters.every(({ column, allowed }) => allowed.has(row[column])),
  );
}

export const leafKey = (row: LeafRow): string => `${row.network}:${row.campaign}:${row.country}:${row.date}`;

/** A leaf appearing twice would be counted twice; refuse the data instead. */
export function assertUniqueLeafKeys(rows: readonly LeafRow[], source: string): void {
  const seen = new Set<string>();
  for (const row of rows) {
    const key = leafKey(row);
    if (seen.has(key)) throw new DataLoadError("DUPLICATE_KEY", `duplicate leaf ${key} in ${source}`);
    seen.add(key);
  }
}
