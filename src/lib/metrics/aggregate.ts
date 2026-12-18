// Grouping helpers on leaf rows. Leaf accumulators are cached per (row, context) so the four grouping levels,
// the Total row, filters and charts reuse them.
import type { LeafRow } from "../data/types";
import { leafAccumulator, sumAccumulators, type Accumulator, type MetricContext } from "./accumulator";

export type GroupDimension = "network" | "campaign" | "country" | "date";

const cacheByContext = new WeakMap<MetricContext, WeakMap<LeafRow, Accumulator>>();

/** Accumulator of one leaf, built once per (row, ctx). The grid uses it for its own group sums. */
export function cachedLeaf(row: LeafRow, ctx: MetricContext): Accumulator {
  let cache = cacheByContext.get(ctx);
  if (!cache) {
    cache = new WeakMap();
    cacheByContext.set(ctx, cache);
  }
  let acc = cache.get(row);
  if (!acc) {
    acc = leafAccumulator(row, ctx);
    cache.set(row, acc);
  }
  return acc;
}

/** Accumulator of a set of leaves. Pass the same ctx object across calls to reuse leaf work. */
export function aggregateRows(rows: readonly LeafRow[], ctx: MetricContext): Accumulator {
  return sumAccumulators(rows.map((row) => cachedLeaf(row, ctx)));
}

/** Splits rows by one dimension, keeping first-seen order of the keys. */
export function groupRowsBy(rows: readonly LeafRow[], dimension: GroupDimension): Map<string | number, LeafRow[]> {
  const groups = new Map<string | number, LeafRow[]>();
  for (const row of rows) {
    const key = row[dimension];
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}
