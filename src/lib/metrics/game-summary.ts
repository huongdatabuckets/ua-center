// Figures of a game card on the All Apps page (docs/SPEC.md "Trang All Apps").
import type { LeafRow, Yyyymmdd } from "../data/types";

export interface GameSummary {
  /** Σcost / distinct days with data. */
  readonly avgDailyCost: number | null;
  /** Σ(daily ad revenue + daily IAP revenue) / distinct days, gross of store fee. */
  readonly avgDailyRevenue: number | null;
  readonly firstDate: Yyyymmdd | null;
  readonly lastDate: Yyyymmdd | null;
  readonly days: number;
}

export function summarizeGame(rows: readonly LeafRow[]): GameSummary {
  const dates = new Set(rows.map((r) => r.date));
  if (dates.size === 0) return { avgDailyCost: null, avgDailyRevenue: null, firstDate: null, lastDate: null, days: 0 };
  const cost = rows.reduce((total, r) => total + r.costs, 0);
  const revenue = rows.reduce((total, r) => total + r.ad_rev + r.iap_rev, 0);
  const sorted = [...dates].sort((a, b) => a - b);
  return {
    avgDailyCost: cost / dates.size,
    avgDailyRevenue: revenue / dates.size,
    firstDate: sorted[0]!,
    lastDate: sorted[sorted.length - 1]!,
    days: dates.size,
  };
}
