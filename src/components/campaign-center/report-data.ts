// The rows of one report and the game data they are read against, taken at the same moment.
// Campaign status, the last data date and the report's own rows must come from one copy of the data: when the
// source replaces what it holds (ten minutes old, or a new UTC day) a report that mixed the new range with the
// game data loaded earlier would call a campaign "Not running" while showing its cost of today.
import { dataExtent, type DataExtent } from "@/lib/data/data-extent";
import type { DataSource, LeafRow } from "@/lib/data/types";
import { ALL_DATES } from "@/lib/data/uploaded-source";
import { toLoadParams } from "@/lib/metrics/report-rows";
import type { ReportQuery } from "@/lib/url-state/codec";

export interface GameRows {
  readonly rows: readonly LeafRow[];
  readonly extent: DataExtent | null;
}

export interface ReportData {
  /** Rows of the query's date range and filters. */
  readonly rows: readonly LeafRow[];
  /** Every row of the game as the source held it when `rows` was read. */
  readonly game: GameRows;
}

export async function loadReportData(source: DataSource, gameId: string, query: ReportQuery): Promise<ReportData> {
  // Asked together, before either answers, so a source that renews its data serves both from the same copy.
  const [rows, all] = await Promise.all([source.load(gameId, toLoadParams(query, query.dimensionFilters)), source.load(gameId, ALL_DATES)]);
  return { rows, game: { rows: all, extent: dataExtent(all) } };
}
