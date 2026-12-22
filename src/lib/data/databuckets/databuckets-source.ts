// Phase 2 DataSource: the game's insight QueryModel → bind variables → run on Databuckets through MCP → the same
// LeafRow normalizing as the Phase 1 CSV exports (docs/DATA.md "Phase 2"), so every number is worked out the same way.
import "server-only";
import { applyLoadParams, assertUniqueLeafKeys, validateLoadParams } from "../apply-load-params";
import { parseLeafTable } from "../csv-snapshot-source";
import { DataLoadError, type DataSource, type GameInfo, type LeafRow, type LoadParams } from "../types";
import { daysBetween, shiftDays } from "../yyyymmdd";
import { bindVariables, type DatabucketsQueryModel } from "./bind-variables";
import type { DatabucketsClient, RunOptions, RunResult } from "./client";
import { repairKeyUnion } from "./empty-key-steps";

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

/** Queries in flight on Databuckets at one time, over every request this source serves. */
const MAX_CONCURRENT_RUNS = 3;
/** Chunks aim at this share of the rows Databuckets keeps, so most fit on the first try. */
const CHUNK_HEADROOM = 0.8;
/** A longer range starts in parts of this many days: the packed key list of about 5 days passes Lua's 256 KB limit. */
const FIRST_CHUNK_DAYS = 4;
/** Most queries one load may run: every part can need a rerun, and a part can be split again. */
const maxRuns = (days: number) => 24 + 3 * days;

interface DateRange {
  readonly from: number;
  readonly to: number;
}

interface RangeRun {
  readonly result: RunResult;
  /** No step that feeds the report has a row for the range. */
  readonly noData: boolean;
}

type Run = (range: DateRange) => Promise<RangeRun>;

/** Splits [from, to] into consecutive ranges of at most `days` days. */
export function splitRange({ from, to }: DateRange, days: number): DateRange[] {
  const ranges: DateRange[] = [];
  for (let start = from; start <= to; start = shiftDays(start, days)) {
    const end = shiftDays(start, days - 1);
    ranges.push({ from: start, to: end < to ? end : to });
  }
  return ranges;
}

/** Lets at most `limit` tasks run at once; the rest wait in arrival order. */
export function createGate(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
  const waiting: (() => void)[] = [];
  let active = 0;
  const release = () => {
    active -= 1;
    waiting.shift()?.();
  };
  return (task) =>
    new Promise((resolve, reject) => {
      const start = () => {
        active += 1;
        Promise.resolve().then(task).then(resolve, reject).finally(release);
      };
      if (active < limit) start();
      else waiting.push(start);
    });
}

export class DatabucketsSource implements DataSource {
  private readonly gate = createGate(MAX_CONCURRENT_RUNS);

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
    const run = this.budgeted(daysBetween(checked.from, checked.to) + 1, (range) =>
      this.runOnce(bindVariables(model, { ...checked, ...range }), { orgId: game.orgId, title: `UA Center · ${game.name} ${range.from}-${range.to}` }),
    );
    const rows = await this.loadRange(game, run, checked, true);
    assertUniqueLeafKeys(rows, `${game.id} (Databuckets ${checked.from}-${checked.to})`);
    // The query already filters; applying the params again keeps the contract exact (dates outside the range,
    // values the insight matches loosely).
    return applyLoadParams(rows, checked);
  }

  /**
   * One load's runs: at most MAX_CONCURRENT_RUNS in flight (shared with other loads), none started once a part has
   * failed, and never more than the load's budget, so one request cannot flood the organization's quota.
   */
  private budgeted(days: number, run: Run): Run {
    const state = { runs: 0, failed: false };
    return (range) =>
      this.gate(async () => {
        if (state.failed) throw new DataLoadError("UPSTREAM", "another part of this report failed");
        state.runs += 1;
        if (state.runs > maxRuns(days)) throw new DataLoadError("UPSTREAM", `the report needed more than ${maxRuns(days)} Databuckets queries`);
        try {
          return await run(range);
        } catch (error) {
          state.failed = true;
          throw error;
        }
      });
  }

  /** One run; a report blanked by empty key steps (OPEN-QUESTIONS #30) is run once more without those steps' keys. */
  private async runOnce(query: DatabucketsQueryModel, options: RunOptions): Promise<RangeRun> {
    const result = await this.client.runQuery(query, options);
    if (result.columns.length > 0 || !result.stepRows) return { result, noData: false };
    const repair = repairKeyUnion(query, result.stepRows);
    if (repair.kind === "no-keys") return { result, noData: true };
    if (repair.kind === "none") return { result, noData: false };
    return { result: await this.client.runQuery(repair.model, options), noData: false };
  }

  /**
   * Databuckets keeps at most a fixed number of rows per result, and the insight packs every row key of the range into
   * one string that Lua caps at 256 KB (past that the report comes back with no columns). A range that hits either
   * limit is split by install date (each leaf row depends only on its own date, so the parts add up to the whole).
   */
  private async loadRange(game: GameInfo, run: Run, range: DateRange, first = false): Promise<LeafRow[]> {
    const days = daysBetween(range.from, range.to) + 1;
    if (first && days > FIRST_CHUNK_DAYS) return this.loadParts(game, run, splitRange(range, FIRST_CHUNK_DAYS));

    const { result, noData } = await run(range);
    if (noData) return [];
    const noTable = result.columns.length === 0;
    if (!result.truncated && !noTable) {
      return parseLeafTable(result.columns, result.rows, `${game.id} (Databuckets ${range.from}-${range.to})`);
    }
    if (days === 1) {
      // Never an empty day by default: some step has rows, so a blank answer means the report could not be built.
      const reason = noTable ? "came back with no table although Databuckets has rows for it" : `has ${result.totalRows} rows, more than Databuckets keeps for one result`;
      throw new DataLoadError("UPSTREAM", `one day (${range.from}) ${reason}`);
    }
    return this.loadParts(game, run, splitRange(range, this.chunkDays(result, days)));
  }

  private async loadParts(game: GameInfo, run: Run, parts: readonly DateRange[]): Promise<LeafRow[]> {
    return (await Promise.all(parts.map((part) => this.loadRange(game, run, part)))).flat();
  }

  /** Days per part: sized from the row count when the result was cut, else half the range. */
  private chunkDays(result: RunResult, days: number): number {
    const half = Math.ceil(days / 2);
    if (!result.truncated) return half;
    const kept = Math.max(result.rows.length, 1);
    return Math.min(half, Math.max(1, Math.floor((days * kept * CHUNK_HEADROOM) / result.totalRows)));
  }
}
