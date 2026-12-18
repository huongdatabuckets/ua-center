// Phase 2 DataSource skeleton: insight → bind variables → cached result or run (docs/DATA.md "Phase 2").
// The response format of get_query_result2 / run_insight2 is not known yet, so load() stops with UNSUPPORTED
// after the calls; once known, convert each row with toLeafRow (shared with the CSV source).
import "server-only";
import { validateLoadParams } from "../apply-load-params";
import { DataLoadError, type DataSource, type GameInfo, type LeafRow, type LoadParams } from "../types";
import { bindVariables, type DatabucketsQueryModel } from "./bind-variables";
import type { DatabucketsClient } from "./client";

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

/** Pulls the QueryModel out of a get_insight response. */
export function extractQueryModel(insight: unknown): DatabucketsQueryModel {
  const query = isObject(insight) ? insight.query : undefined;
  if (!isObject(query) || !isObject(query.variable_values)) {
    throw new DataLoadError("UNSUPPORTED", "Databuckets insight has no query with variable_values");
  }
  return query as DatabucketsQueryModel;
}

/** Placeholder until the result format is confirmed (Phase 2). */
function toLeafRows(result: unknown): readonly LeafRow[] {
  void result;
  throw new DataLoadError("UNSUPPORTED", "reading Databuckets results is not supported yet (Phase 2)");
}

export class DatabucketsSource implements DataSource {
  constructor(
    private readonly games: readonly GameInfo[],
    private readonly client: DatabucketsClient,
  ) {}

  async listGames(): Promise<readonly GameInfo[]> {
    return this.games;
  }

  async load(gameId: string, params: LoadParams): Promise<readonly LeafRow[]> {
    const checked = validateLoadParams({ ...params });
    const game = this.games.find((g) => g.id === gameId);
    if (!game) throw new DataLoadError("GAME_NOT_FOUND", `unknown game "${gameId}"`);

    const query = bindVariables(extractQueryModel(await this.client.getInsight(game.insightId)), checked);
    const cached = await this.client.getQueryResult(game.orgId, query);
    return toLeafRows(cached ?? (await this.client.runInsight(game.orgId, query)));
  }
}
