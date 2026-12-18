// Games from data/games.json, read on the server (layouts and /api/report).
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseGamesJson } from "../../../scripts/games-schema.mjs";
import type { GameInfo } from "./types";

export async function readServerGames(): Promise<readonly GameInfo[]> {
  return parseGamesJson(await readFile(join(process.cwd(), "data", "games.json"), "utf8")) as readonly GameInfo[];
}

export async function findServerGame(gameId: string): Promise<GameInfo | undefined> {
  return (await readServerGames()).find((g) => g.id === gameId);
}
