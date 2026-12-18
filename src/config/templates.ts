// Column templates. "Super" = Cost Center's template, columns in the order of reference/COSTCENTER-UI.md
// "Danh sách cột template Super". Columns without data are dropped when shown (available: false).
import { METRIC_BY_ID, type MetricDef } from "./metrics";

export interface ColumnTemplate {
  readonly id: string;
  readonly name: string;
  readonly metricIds: readonly string[];
}

export const SUPER_TEMPLATE_ORDER: readonly string[] = [
  "bid", "totalbudget", "dailybudget", "spend", "installs", "attinstalls", "ecpi", "attecpi",
  "d0ltv", "d1ltv", "d3ltv", "d7ltv", "d14ltv",
  "d0roas", "d1roas", "d2roas", "d3roas", "d7roas", "d14roas",
  "d1", "d2", "d3", "d7", "d14",
  "adrevenue", "iaprevenue", "medadrevenue", "mediaprevenue",
  "activeusers", "duration", "sessions", "ocvr", "ecpm", "cvr", "impressions", "ctr", "clicks", "ecpc", "rpdau", "ipdau",
  "d1adltv", "d3adltv", "d7adltv", "d14adltv", "d1iapltv", "d3iapltv", "d7iapltv", "d14iapltv",
  "aduv24h", "rpm", "paidusers", "paidrate",
  "interipdau", "interrpm", "interrpdau", "rewardipdau", "rewardrpm", "rewardrpdau",
  "banneripdau", "bannerrpm", "bannerrpdau", "openipdau", "openrpdau",
  "advertisingoptinrate", "arppu", "extraiaprevenue", "medextraiaprevenue", "iaprpdau",
  "benchmark", "predict", "update",
];

export const DEFAULT_TEMPLATE: ColumnTemplate = { id: "super", name: "Super", metricIds: SUPER_TEMPLATE_ORDER };

export const TEMPLATES: readonly ColumnTemplate[] = [DEFAULT_TEMPLATE];

/** Metrics a template shows, in its order, without columns that have no data yet. */
export function templateMetrics(template: ColumnTemplate): MetricDef[] {
  return template.metricIds.flatMap((id) => {
    const metric = METRIC_BY_ID.get(id);
    if (!metric) throw new Error(`template "${template.id}" lists unknown metric "${id}"`);
    return metric.available ? [metric] : [];
  });
}
