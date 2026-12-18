// Phase 2 DataSource: the game's insight QueryModel → bind variables → run on Databuckets through MCP → the same
// LeafRow normalizing as the Phase 1 CSV exports (docs/DATA.md "Phase 2"), so every number is worked out the same way.
import "server-only";
import { applyLoadParams, validateLoadParams } from "../apply-load-params";
import { parseLeafTable } from "../csv-snapshot-source";
import { DataLoadError, type DataSource, type GameInfo, type LeafRow, type LoadParams } from "../types";
import { bindVariables, type DatabucketsQueryModel } from "./bind-variables";
import type { DatabucketsClient } from "./client";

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

    const query = bindVariables(await this.loadQuery(game), checked);
    const title = `UA Center · ${game.name} ${checked.from}-${checked.to}`;
    const table = await this.client.runQuery(query, { orgId: game.orgId, title });
    // The query already filters; applying the params again keeps the contract exact (dates outside the range,
    // values the insight matches loosely) and checks the result like an exported file.
    return applyLoadParams(parseLeafTable(table.columns, table.rows, `${game.id} (Databuckets)`), checked);
  }
}
