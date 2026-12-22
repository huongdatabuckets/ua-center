// GET /api/report?game=&from=yyyymmdd&to=yyyymmdd[&network=..][&campaign=..][&country=..]
// The browser only calls this route. Each viewer's Databuckets MCP token is read from their encrypted cookie and
// stays on the server (docs/DATA.md "Phase 2").
import "server-only";
import { CachedSource } from "@/lib/data/cached-source";
import { createDatabucketsClient } from "@/lib/data/databuckets/client";
import { DatabucketsSource } from "@/lib/data/databuckets/databuckets-source";
import { readServerQuery } from "@/lib/data/databuckets/server-queries";
import { createReportHandler } from "@/lib/data/report-api";
import { readServerGames } from "@/lib/data/server-games";
import type { DataSource, GameInfo } from "@/lib/data/types";
import { requestViewer } from "@/server/auth/handlers";
import { tokenKey } from "@/server/auth/mcp-token";
import { viewerMcpToken } from "@/server/auth/mcp-token-handlers";
import { clientKey, createRateLimiter } from "@/server/http/rate-limit";

export const dynamic = "force-dynamic";

/** Results stay fresh for 10 minutes: Databuckets data updates a few times a day, and every call runs the query. */
const CACHE = { ttlMs: 10 * 60 * 1000, maxEntries: 50 };

/** Tokens whose source (and cache) the server keeps at once; the one unused longest is dropped first. */
const MAX_SOURCES = 50;

const sources = new Map<string, DataSource>();

/**
 * One cached source per token (and configuration and game list). A cache is never shared between tokens, so nobody
 * is served numbers that their own token did not fetch. People who share one token share its cache.
 */
function sourceFor(config: { mcpUrl: string; mcpToken: string }, games: readonly GameInfo[]): DataSource {
  const key = JSON.stringify([config.mcpUrl, tokenKey(config.mcpToken), games]);
  const known = sources.get(key);
  // Re-inserting keeps the map in order of last use.
  sources.delete(key);
  const source = known ?? new CachedSource(new DatabucketsSource(games, createDatabucketsClient({ url: config.mcpUrl, token: config.mcpToken }), readServerQuery), CACHE);
  sources.set(key, source);
  if (sources.size > MAX_SOURCES) sources.delete(sources.keys().next().value as string);
  return source;
}

/** Report requests one viewer may make: a page load asks once or twice, and each miss runs Databuckets queries. */
const limiter = createRateLimiter({ limit: 60, windowMs: 5 * 60 * 1000 });

const handler = createReportHandler({
  authorize: (request) => {
    const viewer = requestViewer(request);
    // Signed in: counted per account. Sign-in off: per client address (one shared count when the address is unknown).
    return viewer && { games: viewer.games, limitKey: viewer.email ?? `ip:${clientKey(request.headers)}`, mcpToken: viewerMcpToken(request, viewer) };
  },
  allow: (limitKey) => limiter.take(limitKey),
  readEnv: () => ({ mcpUrl: process.env.DATABUCKETS_MCP_URL }),
  loadGames: readServerGames,
  createSource: sourceFor,
  log: (message, details) => console.error(`[api/report] ${message}`, details ?? {}),
});

export function GET(request: Request): Promise<Response> {
  return handler(request);
}
