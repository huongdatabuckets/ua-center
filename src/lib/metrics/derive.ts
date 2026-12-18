// Metric values from an accumulator, through the registry in src/config/metrics.ts.
import { METRIC_BY_ID, type MetricDef } from "@/config/metrics";
import type { Accumulator } from "./accumulator";

export function metricValue(metric: string | MetricDef, acc: Accumulator): number | null {
  const def = typeof metric === "string" ? METRIC_BY_ID.get(metric) : metric;
  if (!def) throw new Error(`unknown metric "${String(metric)}"`);
  return def.available ? def.value(acc) : null;
}

export function deriveMetrics(acc: Accumulator, metrics: readonly MetricDef[]): Record<string, number | null> {
  return Object.fromEntries(metrics.map((m) => [m.id, metricValue(m, acc)]));
}
