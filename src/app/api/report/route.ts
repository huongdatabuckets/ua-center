// GET /api/report?game=&from=yyyymmdd&to=yyyymmdd[&network=..][&campaign=..][&country=..]
// The browser only calls this route; the Databuckets token stays on the server (docs/DATA.md "Phase 2").
import "server-only";
import { createDatabucketsClient } from "@/lib/data/databuckets/client";
import { DatabucketsSource } from "@/lib/data/databuckets/databuckets-source";
import { createReportHandler } from "@/lib/data/report-api";
import { readServerGames } from "@/lib/data/server-games";

export const dynamic = "force-dynamic";

const handler = createReportHandler({
  readEnv: () => ({ apiUrl: process.env.DATABUCKETS_API_URL, token: process.env.DATABUCKETS_TOKEN }),
  loadGames: readServerGames,
  createSource: ({ apiUrl, token }, games) =>
    new DatabucketsSource(games, createDatabucketsClient({ baseUrl: apiUrl, token })),
  log: (message, details) => console.error(`[api/report] ${message}`, details ?? {}),
});

export function GET(request: Request): Promise<Response> {
  return handler(request);
}
