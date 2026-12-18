// GET /api/report?game=&from=yyyymmdd&to=yyyymmdd[&network=..][&campaign=..][&country=..]
// The browser only calls this route; the Databuckets token stays on the server (docs/DATA.md "Phase 2").
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parseGamesJson } from "../../../../scripts/games-schema.mjs";
import { createDatabucketsClient } from "@/lib/data/databuckets/client";
import { DatabucketsSource } from "@/lib/data/databuckets/databuckets-source";
import { createReportHandler } from "@/lib/data/report-api";
import type { GameInfo } from "@/lib/data/types";

export const dynamic = "force-dynamic";

const handler = createReportHandler({
  readEnv: () => ({ apiUrl: process.env.DATABUCKETS_API_URL, token: process.env.DATABUCKETS_TOKEN }),
  loadGames: async () =>
    parseGamesJson(await readFile(join(process.cwd(), "data", "games.json"), "utf8")) as readonly GameInfo[],
  createSource: ({ apiUrl, token }, games) =>
    new DatabucketsSource(games, createDatabucketsClient({ baseUrl: apiUrl, token })),
  log: (message, details) => console.error(`[api/report] ${message}`, details ?? {}),
});

export function GET(request: Request): Promise<Response> {
  return handler(request);
}
