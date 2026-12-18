// Phase 2 DataSource: the game's insight QueryModel → bind variables → run on Databuckets through MCP → the same
// LeafRow normalizing as the Phase 1 CSV exports (docs/DATA.md "Phase 2"), so every number is worked out the same way.
import "server-only";
import { applyLoadParams, validateLoadParams } from "../apply-load-params";
import { parseLeafTable } from "../csv-snapshot-source";
import { DataLoadError, type DataSource, type GameInfo, type LeafRow, type LoadParams } from "../types";
import { daysBetween, shiftDays } from "../yyyymmdd";
import { bindVariables, type DatabucketsQueryModel } from "./bind-variables";
import type { DatabucketsClient, RunOptions, RunResult } from "./client";
import { withoutEmptyKeySteps } from "./empty-key-steps";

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
      this.runOnce(bindVariables(model, { ...checked, ...range }), { orgId: game.orgId, title: `UA Center · ${game.name} ${range.from}-${range.to}` });
    const rows = await this.loadRange(game, run, checked);
    // The query already filters; applying the params again keeps the contract exact (dates outside the range,
    // values the insight matches loosely).
    return applyLoadParams(rows, checked);
  }

  /** One run; an empty table caused by an empty key step (OPEN-QUESTIONS #30) is run once more without that step's keys. */
  private async runOnce(query: DatabucketsQueryModel, options: RunOptions): Promise<RunResult> {
    const result = await this.client.runQuery(query, options);
    if (result.columns.length > 0 || !result.stepRows) return result;
    const patched = withoutEmptyKeySteps(query, result.stepRows);
    return patched ? this.client.runQuery(patched, options) : result;
  }

  /**
   * Databuckets keeps at most a fixed number of rows per result, and the insight packs every row key of the range into
   * one string that Lua caps at 256 KB (past that the report comes back with no columns). A range that hits either
   * limit is split by install date (each leaf row depends only on its own date, so the parts add up to the whole).
   */
  private async loadRange(game: GameInfo, run: (range: DateRange) => Promise<RunResult>, range: DateRange): Promise<LeafRow[]> {
    const result = await run(range);
    const days = daysBetween(range.from, range.to) + 1;
    const noTable = result.columns.length === 0;
    if (!result.truncated && !noTable) {
      return parseLeafTable(result.columns, result.rows, `${game.id} (Databuckets ${range.from}-${range.to})`);
    }
    if (days === 1) {
      // One day with no table even after the empty-key rerun has no report rows (e.g. not loaded into Databuckets yet).
      if (noTable) return [];
      throw new DataLoadError("UPSTREAM", `one day (${range.from}) has ${result.totalRows} rows, more than Databuckets keeps for one result`);
    }
    const parts = await inBatches(
      splitRange(range, this.chunkDays(result, days)).map((part) => () => this.loadRange(game, run, part)),
      CHUNK_CONCURRENCY,
    );
    return parts.flat();
  }

  /** Days per part: sized from the row count when the result was cut, else half the range. */
  private chunkDays(result: RunResult, days: number): number {
    const half = Math.ceil(days / 2);
    if (!result.truncated) return half;
    const kept = Math.max(result.rows.length, 1);
    return Math.min(half, Math.max(1, Math.floor((days * kept * CHUNK_HEADROOM) / result.totalRows)));
  }
}
