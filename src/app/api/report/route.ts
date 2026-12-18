// GET /api/report?game=&from=yyyymmdd&to=yyyymmdd[&network=..][&campaign=..][&country=..]
// The browser only calls this route; the Databuckets MCP token stays on the server (docs/DATA.md "Phase 2").
import "server-only";
import { CachedSource } from "@/lib/data/cached-source";
import { createDatabucketsClient } from "@/lib/data/databuckets/client";
import { DatabucketsSource } from "@/lib/data/databuckets/databuckets-source";
import { readServerQuery } from "@/lib/data/databuckets/server-queries";
import { createReportHandler } from "@/lib/data/report-api";
import { readServerGames } from "@/lib/data/server-games";
import type { DataSource, GameInfo } from "@/lib/data/types";

export const dynamic = "force-dynamic";

/** Results stay fresh for 10 minutes: Databuckets data updates a few times a day, and every call runs the query. */
const CACHE = { ttlMs: 10 * 60 * 1000, maxEntries: 50 };

let shared: { key: string; source: DataSource } | null = null;

/** One cached source per server process (per configuration and game list), shared by all requests. */
function sharedSource(config: { mcpUrl: string; mcpToken: string }, games: readonly GameInfo[]): DataSource {
  const key = JSON.stringify([config.mcpUrl, config.mcpToken.length, games]);
  if (shared?.key !== key) {
    const client = createDatabucketsClient({ url: config.mcpUrl, token: config.mcpToken });
    shared = { key, source: new CachedSource(new DatabucketsSource(games, client, readServerQuery), CACHE) };
  }
  return shared.source;
}

const handler = createReportHandler({
  readEnv: () => ({ mcpUrl: process.env.DATABUCKETS_MCP_URL, mcpToken: process.env.DATABUCKETS_MCP_TOKEN }),
  loadGames: readServerGames,
  createSource: sharedSource,
  log: (message, details) => console.error(`[api/report] ${message}`, details ?? {}),
});

export function GET(request: Request): Promise<Response> {
  return handler(request);
}
