// Campaign status inferred from cost (docs/DATA.md "Trạng thái campaign"; OPEN-QUESTIONS #3, #13).
import type { LeafRow, Yyyymmdd } from "../data/types";

export type CampaignStatus = "running" | "notRunning" | "unknown";

export const campaignKey = (network: string, campaign: string): string => `${network}\u0000${campaign}`;

/**
 * Running: cost > 0 on the last data date. Not running: cost in the rows but 0 on the last date.
 * Unknown: no cost at all (organic, unattributed, install-only campaigns).
 */
export function campaignStatuses(rows: readonly LeafRow[], lastDataDate: Yyyymmdd): Map<string, CampaignStatus> {
  const cost = new Map<string, { total: number; last: number }>();
  for (const row of rows) {
    const key = campaignKey(row.network, row.campaign);
    const current = cost.get(key) ?? { total: 0, last: 0 };
    cost.set(key, {
      total: current.total + row.costs,
      last: current.last + (row.date === lastDataDate ? row.costs : 0),
    });
  }
  return new Map(
    [...cost].map(([key, { total, last }]) => [key, last > 0 ? "running" : total > 0 ? "notRunning" : "unknown"]),
  );
}
