// Phase 2 DataSource: the game's insight QueryModel → bind variables → run on Databuckets through MCP → the same
// LeafRow normalizing as the Phase 1 CSV exports (docs/DATA.md "Phase 2"), so every number is worked out the same way.
import "server-only";
import { applyLoadParams, validateLoadParams } from "../apply-load-params";
import { parseLeafTable } from "../csv-snapshot-source";
import { DataLoadError, type DataSource, type GameInfo, type LeafRow, type LoadParams } from "../types";
import { daysBetween, shiftDays } from "../yyyymmdd";
import { bindVariables, type DatabucketsQueryModel } from "./bind-variables";
import type { DatabucketsClient, RunResult } from "./client";

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/**
 * Pulls the QueryModel out of a saved insight ({ insight_id?, query }), as Copy QueryModel on the insight gives it. With an
 * expected insight id, refuses a file saved from another insight.
 */
export function extractQueryModel(saved: unknown, expectedInsightId?: number): DatabucketsQueryModel {
  const record = isObject(saved) ? saved : {};
  const savedId = record.insight_id ?? record.id;
  if (expectedInsightId !== undefined && savedId !== undefined && savedId !== expectedInsightId) {
    throw new DataLoadError("UNSUPPORTED", `the saved query is from insight ${String(savedId)}, not ${expectedInsightId}`);
  }
  const query = record.query;
  if (!isObject(query) || !isObject(query.variable_values)) {
    throw new DataLoadError("UNSUPPORTED", "the saved insight has no query with variable_values");
  }
  return query as DatabucketsQueryModel;
}

export type LoadQuery = (game: GameInfo) => Promise<DatabucketsQueryModel>;

/** Date chunks run at the same time when a range is too large for one result. */
const CHUNK_CONCURRENCY = 3;
/** Chunks aim at this share of the rows Databuckets keeps, so most fit on the first try. */
const CHUNK_HEADROOM = 0.8;

interface DateRange {
  readonly from: number;
  readonly to: number;
}

/** Splits [from, to] into consecutive ranges of at most `days` days. */
export function splitRange({ from, to }: DateRange, days: number): DateRange[] {
  const ranges: DateRange[] = [];
  for (let start = from; start <= to; start = shiftDays(start, days)) {
    const end = shiftDays(start, days - 1);
    ranges.push({ from: start, to: end < to ? end : to });
  }
  return ranges;
}

/** Runs tasks with at most `limit` in flight; results keep the order of `tasks`. */
async function inBatches<T>(tasks: readonly (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = [];
  for (let start = 0; start < tasks.length; start += limit) {
    results.push(...(await Promise.all(tasks.slice(start, start + limit).map((task) => task()))));
  }
  return results;
}

export class DatabucketsSource implements DataSource {
  constructor(
    private readonly games: readonly GameInfo[],
    private readonly client: DatabucketsClient,
    private readonly loadQuery: LoadQuery,
  ) {}

  async listGames(): Promise<readonly GameInfo[]> {
    return this.games;
  }

  async load(gameId: string, params: LoadParams): Promise<readonly LeafRow[]> {
    const checked = validateLoadParams({ ...params });
    const game = this.games.find((g) => g.id === gameId);
    if (!game) throw new DataLoadError("GAME_NOT_FOUND", `unknown game "${gameId}"`);

    const model = await this.loadQuery(game);
    const run = (range: DateRange) =>
      this.client.runQuery(bindVariables(model, { ...checked, ...range }), { orgId: game.orgId, title: `UA Center · ${game.name} ${range.from}-${range.to}` });
    const rows = await this.loadRange(game, run, checked);
    // The query already filters; applying the params again keeps the contract exact (dates outside the range,
    // values the insight matches loosely).
    return applyLoadParams(rows, checked);
  }

  /**
   * Databuckets keeps at most a fixed number of rows per result. A range that produces more is split by install
   * date (each leaf row depends only on its own date, so the parts add up to the whole) and the parts are joined.
   */
  private async loadRange(game: GameInfo, run: (range: DateRange) => Promise<RunResult>, range: DateRange): Promise<LeafRow[]> {
    const result = await run(range);
    const parse = (r: RunResult) => parseLeafTable(r.columns, r.rows, `${game.id} (Databuckets ${range.from}-${range.to})`);
    if (!result.truncated) return parse(result);
    const days = daysBetween(range.from, range.to) + 1;
    if (days === 1) {
      throw new DataLoadError("UPSTREAM", `one day (${range.from}) has ${result.totalRows} rows, more than Databuckets keeps for one result`);
    }
    const kept = Math.max(result.rows.length, 1);
    const chunkDays = Math.min(Math.ceil(days / 2), Math.max(1, Math.floor((days * kept * CHUNK_HEADROOM) / result.totalRows)));
    const parts = await inBatches(
      splitRange(range, chunkDays).map((part) => () => this.loadRange(game, run, part)),
      CHUNK_CONCURRENCY,
    );
    return parts.flat();
  }
}
