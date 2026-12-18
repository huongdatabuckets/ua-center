// QueryModel of each game's insight, saved under queries/<gameId>.json (docs/DATA.md "Phase 2"). The app only runs
// queries, so the model is copied from the insight once and kept here; read on the server only.
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { DataLoadError, type GameInfo } from "../types";
import { extractQueryModel } from "./databuckets-source";
import type { DatabucketsQueryModel } from "./bind-variables";

const SAFE_GAME_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

export async function readServerQuery(game: GameInfo): Promise<DatabucketsQueryModel> {
  if (!SAFE_GAME_ID.test(game.id)) throw new DataLoadError("GAME_NOT_FOUND", `unknown game "${game.id}"`);
  let text: string;
  try {
    text = await readFile(join(process.cwd(), "queries", `${game.id}.json`), "utf8");
  } catch {
    throw new DataLoadError("UNSUPPORTED", `queries/${game.id}.json is missing: copy the QueryModel of insight ${game.insightId}`);
  }
  let saved: unknown;
  try {
    saved = JSON.parse(text);
  } catch {
    throw new DataLoadError("UNSUPPORTED", `queries/${game.id}.json is not valid JSON`);
  }
  return extractQueryModel(saved, game.insightId);
}
