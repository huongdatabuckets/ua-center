// Total row while a column filter is on. AG Grid works the Total out before it applies column filters to the group
// rows, so on its own the Total keeps counting rows the filter has hidden, on screen and in the CSV.
import type { MetricDef } from "@/config/metrics";
import type { LeafRow } from "@/lib/data/types";
import type { Accumulator, MetricContext } from "@/lib/metrics/accumulator";
import { cachedLeaf } from "@/lib/metrics/aggregate";
import { ACC, groupAgg, type GroupAgg } from "./grid-model";

/** The parts of an AG Grid row node this reads. */
export interface FilteredNode {
  readonly level: number;
  readonly group?: boolean;
  readonly footer?: boolean;
  readonly aggData?: unknown;
  readonly data?: LeafRow;
}

/**
 * The Total of the top-level rows the filter kept: their leaves, each counted once, summed and then divided, like
 * every other number of the table. So the Total always equals what the top-level rows on screen add up to.
 */
export function filteredTotal(
  forEachNodeAfterFilter: (visit: (node: FilteredNode) => void) => void,
  ctx: MetricContext,
  metrics: readonly MetricDef[],
): GroupAgg {
  const kept: Accumulator[] = [];
  forEachNodeAfterFilter((node) => {
    if (node.level !== 0 || node.footer) return;
    if (node.group) {
      const acc = (node.aggData as GroupAgg | undefined)?.[ACC];
      if (acc) kept.push(acc);
    } else if (node.data) {
      kept.push(cachedLeaf(node.data, ctx));
    }
  });
  return groupAgg(kept, metrics);
}

/** Whether the Total row already shows these numbers. Compares the raw sums, so no metric is worked out for it. */
export function sameTotal(shown: GroupAgg | undefined, next: GroupAgg): boolean {
  const a = shown?.[ACC];
  const b = next[ACC];
  if (!a) return false;
  return a.dates.size === b.dates.size && a.values.length === b.values.length && a.values.every((value, i) => Object.is(value, b.values[i]));
}
