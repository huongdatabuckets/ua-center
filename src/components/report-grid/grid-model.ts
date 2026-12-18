// Pure pieces of the report grid: group numbers, sibling maxima for cell colours, and the mapping between
// AG Grid column state and the URL (sort, shown columns). No AG Grid or React imports, so they are unit-tested.
import type { MetricDef } from "@/config/metrics";
import { sameList } from "@/config/views";
import { sumAccumulators, type Accumulator } from "@/lib/metrics/accumulator";
import { deriveMetrics } from "@/lib/metrics/derive";
import { GROUP_SORT_ID, type SortItem } from "@/lib/url-state/codec";

/** colId AG Grid gives the single grouping column. */
export const AUTO_GROUP_COL_ID = "ag-Grid-AutoColumn";

/** Key of the summed accumulator inside aggData; a symbol so it can never clash with a metric id. */
export const ACC = Symbol("accumulator");

/**
 * aggData of a group row (and the Total row): every metric under its own id, because AG Grid sorts and filters
 * group rows by reading aggData[colId] directly, plus the summed accumulator that parent groups add up.
 */
export type GroupAgg = Readonly<Record<string, number | null>> & { readonly [ACC]: Accumulator };

export function groupAgg(accs: readonly Accumulator[], metrics: readonly MetricDef[]): GroupAgg {
  const acc = sumAccumulators(accs);
  return { ...deriveMetrics(acc, metrics), [ACC]: acc };
}

const maxCache = new WeakMap<readonly object[], Map<string, number | null>>();

/**
 * Largest positive value of one column among sibling rows (docs/SPEC.md "so với các dòng cùng cấp cùng cha").
 * Cached on the sibling array: AG Grid builds a new array whenever filtering or new data changes the siblings.
 */
export function siblingMaxOf<T extends object>(siblings: readonly T[], colId: string, valueOf: (node: T) => number | null): number | null {
  let byColumn = maxCache.get(siblings);
  if (!byColumn) {
    byColumn = new Map();
    maxCache.set(siblings, byColumn);
  }
  if (!byColumn.has(colId)) {
    const max = siblings.reduce<number>((best, node) => Math.max(best, valueOf(node) ?? 0), 0);
    byColumn.set(colId, max > 0 ? max : null);
  }
  return byColumn.get(colId)!;
}

/** The parts of AG Grid's ColumnState these helpers read. */
export interface ColumnStateLike {
  readonly colId: string;
  readonly hide?: boolean | null;
  readonly sort?: "asc" | "desc" | null;
  readonly sortIndex?: number | null;
}

export function sortFromState(state: readonly ColumnStateLike[]): SortItem[] {
  return state
    .filter((col): col is ColumnStateLike & { sort: "asc" | "desc" } => col.sort === "asc" || col.sort === "desc")
    .sort((a, b) => (a.sortIndex ?? 0) - (b.sortIndex ?? 0))
    .map((col) => ({ colId: col.colId === AUTO_GROUP_COL_ID ? GROUP_SORT_ID : col.colId, dir: col.sort }));
}

/** Shown metric columns in grid order; null when they are exactly the template's, so the URL stays short. */
export function columnsFromState(
  state: readonly ColumnStateLike[],
  metricIds: ReadonlySet<string>,
  templateIds: readonly string[],
): string[] | null {
  const shown = state.filter((col) => metricIds.has(col.colId) && !col.hide).map((col) => col.colId);
  return sameList(shown, templateIds) ? null : shown;
}

/** Order and visibility of metric columns: shown ones first (URL columns or template), then the rest hidden. */
export function metricColumnOrder(
  allIds: readonly string[],
  templateIds: readonly string[],
  columns: readonly string[] | null,
): { id: string; hide: boolean }[] {
  const shown = columns ?? templateIds;
  const shownSet = new Set(shown);
  const hidden = [...templateIds, ...allIds].filter((id, i, list) => !shownSet.has(id) && list.indexOf(id) === i);
  return [...shown.map((id) => ({ id, hide: false })), ...hidden.map((id) => ({ id, hide: true }))];
}
