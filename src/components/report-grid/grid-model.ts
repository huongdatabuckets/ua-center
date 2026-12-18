// Pure pieces of the report grid: group numbers, sibling maxima for cell colours, and the mapping between
// AG Grid column state and the URL (sort, shown columns). No AG Grid or React imports, so they are unit-tested.
import type { MetricDef } from "@/config/metrics";
import { sameList } from "@/config/views";
import { sumAccumulators, type Accumulator } from "@/lib/metrics/accumulator";
import { metricValue } from "@/lib/metrics/derive";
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

/** Per-group cache of metrics already worked out. */
const VALUES = Symbol("values");

interface LazyAgg {
  readonly [ACC]: Accumulator;
  readonly [VALUES]: Map<string, number | null>;
}

/**
 * One prototype per metric list: each metric id is a getter that works the value out from the summed accumulator
 * on first read. AG Grid aggregates every group of the tree on each run (thousands with 20,000 leaves) but only
 * reads the few columns that are sorted, filtered or on screen, so deriving all ~100 metrics up front was most of
 * the Run time.
 */
const protoCache = new WeakMap<readonly MetricDef[], object>();

function lazyAggProto(metrics: readonly MetricDef[]): object {
  const cached = protoCache.get(metrics);
  if (cached) return cached;
  const proto = Object.create(null) as object;
  for (const metric of metrics) {
    Object.defineProperty(proto, metric.id, {
      enumerable: true,
      get(this: LazyAgg) {
        const values = this[VALUES];
        if (!values.has(metric.id)) values.set(metric.id, metricValue(metric, this[ACC]));
        return values.get(metric.id) ?? null;
      },
    });
  }
  protoCache.set(metrics, proto);
  return proto;
}

export function groupAgg(accs: readonly Accumulator[], metrics: readonly MetricDef[]): GroupAgg {
  const agg = Object.create(lazyAggProto(metrics)) as LazyAgg;
  Object.defineProperty(agg, ACC, { value: sumAccumulators(accs) });
  Object.defineProperty(agg, VALUES, { value: new Map() });
  return agg as unknown as GroupAgg;
}

/** scope (the metric context) → sibling array → column → max. */
const maxCache = new WeakMap<object, WeakMap<readonly object[], Map<string, number | null>>>();

/**
 * Largest positive value of one column among sibling rows (docs/SPEC.md "so với các dòng cùng cấp cùng cha").
 * Cached on the sibling array (AG Grid builds a new one whenever filtering or new data changes the siblings) within
 * a scope, the metric context: a new store fee changes the values while AG Grid may keep the same arrays.
 */
export function siblingMaxOf<T extends object>(
  siblings: readonly T[],
  colId: string,
  valueOf: (node: T) => number | null,
  scope: object = maxCache,
): number | null {
  let bySiblings = maxCache.get(scope);
  if (!bySiblings) {
    bySiblings = new WeakMap();
    maxCache.set(scope, bySiblings);
  }
  let byColumn = bySiblings.get(siblings);
  if (!byColumn) {
    byColumn = new Map();
    bySiblings.set(siblings, byColumn);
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
