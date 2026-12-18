// Per-day values for the mini chart: the same leaves as the cell, split by date (docs/SPEC.md "Mini chart").
import type { LeafRow, Yyyymmdd } from "../data/types";
import { daysBetween, shiftDays } from "../data/yyyymmdd";
import type { MetricContext } from "./accumulator";
import { aggregateRows, groupRowsBy } from "./aggregate";
import { metricValue } from "./derive";

export interface DailyPoint {
  readonly date: Yyyymmdd;
  readonly value: number | null;
}

export function dailySeries(
  rows: readonly LeafRow[],
  metricId: string,
  from: Yyyymmdd,
  to: Yyyymmdd,
  ctx: MetricContext,
): DailyPoint[] {
  const days = daysBetween(from, to);
  if (days < 0) throw new RangeError(`invalid range ${from}–${to}`);
  const byDate = groupRowsBy(rows, "date");
  return Array.from({ length: days + 1 }, (_, i) => {
    const date = shiftDays(from, i);
    const dayRows = byDate.get(date);
    return { date, value: dayRows ? metricValue(metricId, aggregateRows(dayRows, ctx)) : null };
  });
}
