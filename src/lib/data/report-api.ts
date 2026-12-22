// Logic of GET /api/report, kept apart from the Next route so it can be tested with fake dependencies.
// Contract: { success, data, error }. 401 without a session, 501 until Databuckets is configured, 428 until the
// viewer has entered their MCP token. Never returns or logs the token.
import { TOKEN_REQUIRED_STATUS } from "@/lib/auth/next-path";
import { DIMENSION_COLUMNS } from "./columns";
import { DataLoadError, type DataLoadErrorCode, type DataSource, type GameInfo, type LoadParams } from "./types";
import { daysBetween, parseYyyymmdd } from "./yyyymmdd";

export interface DatabucketsEnv {
  readonly mcpUrl: string | undefined;
}

/** Who asks: the games they may load (null: every game) and the key their requests are counted under. */
export interface ReportViewer {
  readonly games: readonly string[] | null;
  readonly limitKey: string;
  /** The viewer's own Databuckets MCP token, or null until they enter one. */
  readonly mcpToken: string | null;
}

export interface ReportApiDeps {
  /** The signed-in viewer of the request, or null (answered 401). */
  authorize(request: Request): ReportViewer | null;
  /** false once the viewer has used up their report requests for now (answered 429). */
  allow(limitKey: string): boolean;
  readEnv(): DatabucketsEnv;
  loadGames(): Promise<readonly GameInfo[]>;
  createSource(config: { mcpUrl: string; mcpToken: string }, games: readonly GameInfo[]): DataSource;
  log(message: string, details?: Record<string, unknown>): void;
}

const MAX_RANGE_DAYS = 366;
const MAX_FILTER_VALUES = 200;
const MAX_FILTER_VALUE_LENGTH = 256;
const GAME_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

const STATUS_BY_CODE: Partial<Record<DataLoadErrorCode, number>> = {
  INVALID_PARAMS: 400,
  GAME_NOT_FOUND: 404,
  UNSUPPORTED: 501,
  RATE_LIMITED: 429,
};
const UPSTREAM_STATUS = 502;

class BadRequest extends Error {}

const reply = (status: number, data: unknown, error: string | null) =>
  Response.json({ success: error === null, data, error }, { status, headers: { "Cache-Control": "no-store" } });

function readDate(search: URLSearchParams, name: "from" | "to"): number {
  const date = parseYyyymmdd(search.get(name));
  if (date === null) throw new BadRequest(`${name} must be a yyyymmdd date`);
  return date;
}

function readFilter(search: URLSearchParams, name: string): string[] {
  const values = search.getAll(name);
  if (values.length > MAX_FILTER_VALUES) throw new BadRequest(`${name}: at most ${MAX_FILTER_VALUES} values`);
  if (values.some((v) => v.trim() === "" || v.length > MAX_FILTER_VALUE_LENGTH)) {
    throw new BadRequest(`${name}: values must be 1–${MAX_FILTER_VALUE_LENGTH} characters`);
  }
  return values;
}

function parseRequest(url: URL): { gameId: string; params: LoadParams } {
  const search = url.searchParams;
  const gameId = search.get("game") ?? "";
  if (!GAME_ID_PATTERN.test(gameId)) throw new BadRequest("game is missing or invalid");
  const from = readDate(search, "from");
  const to = readDate(search, "to");
  if (from > to) throw new BadRequest("from must not be after to");
  if (daysBetween(from, to) >= MAX_RANGE_DAYS) throw new BadRequest(`range must be under ${MAX_RANGE_DAYS} days`);
  const filters = Object.fromEntries(DIMENSION_COLUMNS.map((column) => [column, readFilter(search, column)]));
  return { gameId, params: { from, to, ...filters } };
}

function errorReply(error: unknown, log: ReportApiDeps["log"]): Response {
  if (error instanceof BadRequest) return reply(400, null, error.message);
  if (error instanceof DataLoadError) {
    const status = STATUS_BY_CODE[error.code] ?? UPSTREAM_STATUS;
    if (status >= 500) log("report: data source failed", { code: error.code, message: error.message });
    return reply(status, null, error.message);
  }
  log("report: unexpected error", { name: error instanceof Error ? error.name : typeof error });
  return reply(500, null, "Internal error while loading the report");
}

/** Browsers label where a request comes from; a page on another site must not be able to start a Databuckets query. */
const isCrossSite = (request: Request) => request.headers.get("sec-fetch-site") === "cross-site";

export function createReportHandler(deps: ReportApiDeps) {
  return async function handle(request: Request): Promise<Response> {
    if (isCrossSite(request)) return reply(403, null, "This report can only be loaded from the app itself");
    const viewer = deps.authorize(request);
    if (!viewer) return reply(401, null, "Sign in first");
    if (!deps.allow(viewer.limitKey)) return reply(429, null, "Too many report requests, try again in a few minutes");
    const mcpUrl = deps.readEnv().mcpUrl?.trim();
    if (!mcpUrl) return reply(501, null, "Databuckets MCP is not configured on this server");
    const mcpToken = viewer.mcpToken;
    if (!mcpToken) return reply(TOKEN_REQUIRED_STATUS, null, "Enter your Databuckets MCP token first");
    try {
      const { gameId, params } = parseRequest(new URL(request.url));
      const games = await deps.loadGames();
      // A game the viewer may not open is answered like one that does not exist.
      const allowed = viewer.games === null || viewer.games.includes(gameId);
      if (!allowed || !games.some((g) => g.id === gameId)) return reply(404, null, `unknown game "${gameId}"`);
      const rows = await deps.createSource({ mcpUrl, mcpToken }, games).load(gameId, params);
      return reply(200, rows, null);
    } catch (error) {
      return errorReply(error, deps.log);
    }
  };
}
