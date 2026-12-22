// Browser DataSource when the server has Databuckets MCP configured (docs/DATA.md "Phase 2"): games from
// games.json as before, rows from GET /api/report. The key never reaches the browser.
//
// The page first asks for the whole game (ALL_DATES) to learn the date bounds, filter values and campaign status.
// Live, that is the last WINDOW_DAYS days, loaded once; any range inside that window is then cut from it here.
// That is exact: a cohort's numbers come from its own install date and the query reaches 31 days past `to`, so a
// narrower query returns the same rows for the days it covers. Ranges before the window go to the API as asked.
import { applyLoadParams, validateLoadParams } from "./apply-load-params";
import { DataLoadError, type DataLoadErrorCode, type DataSource, type GameInfo, type LeafRow, type LoadParams } from "./types";
import { ALL_DATES } from "./uploaded-source";
import { shiftDays, todayUtc } from "./yyyymmdd";

/** Days the page loads up front in live mode: the date picker, filters and campaign status work within them. */
export const WINDOW_DAYS = 31;
/** A loaded window is reused this long (the server caches for as long); after that the next load asks again. */
export const WINDOW_TTL_MS = 10 * 60 * 1000;

export type FetchJson = (url: string) => Promise<{ status: number; body: unknown }>;

export interface ApiSourceOptions {
  readonly listGames: () => Promise<readonly GameInfo[]>;
  readonly fetchJson: FetchJson;
  readonly today?: () => number;
  /** Milliseconds clock for the window's age; injectable for tests. */
  readonly now?: () => number;
}

const CODE_BY_STATUS: Readonly<Record<number, DataLoadErrorCode>> = {
  400: "INVALID_PARAMS",
  404: "GAME_NOT_FOUND",
  428: "UNSUPPORTED",
  429: "RATE_LIMITED",
  501: "UNSUPPORTED",
};

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export function reportUrl(gameId: string, params: LoadParams): string {
  const search = new URLSearchParams({ game: gameId, from: String(params.from), to: String(params.to) });
  for (const dimension of ["network", "campaign", "country"] as const) {
    for (const value of params[dimension] ?? []) search.append(dimension, value);
  }
  return `/api/report?${search.toString()}`;
}

/** Reads the { success, data, error } envelope; a failure keeps the server's message, which never holds secrets. */
function rowsOf({ status, body }: { status: number; body: unknown }): readonly LeafRow[] {
  const envelope = isObject(body) ? body : {};
  if (status === 200 && envelope.success === true && Array.isArray(envelope.data)) return envelope.data as LeafRow[];
  const message = typeof envelope.error === "string" && envelope.error !== "" ? envelope.error : `the report request failed (HTTP ${status})`;
  throw new DataLoadError(CODE_BY_STATUS[status] ?? "UPSTREAM", message);
}

export class ApiSource implements DataSource {
  private readonly windows = new Map<string, { readonly at: number; readonly rows: Promise<readonly LeafRow[]> }>();
  private readonly today: () => number;
  private readonly now: () => number;

  constructor(private readonly options: ApiSourceOptions) {
    this.today = options.today ?? (() => todayUtc());
    this.now = options.now ?? (() => Date.now());
  }

  /** Refresh: the next load asks the server again instead of reusing a loaded window. */
  invalidate(): void {
    this.windows.clear();
  }

  listGames(): Promise<readonly GameInfo[]> {
    return this.options.listGames();
  }

  async load(gameId: string, params: LoadParams): Promise<readonly LeafRow[]> {
    const checked = validateLoadParams({ ...params });
    const to = this.today();
    const window = { from: shiftDays(to, 1 - WINDOW_DAYS), to };
    const insideWindow = checked.from >= window.from;
    const wholeGame = checked.from === ALL_DATES.from && checked.to === ALL_DATES.to;
    // A range that starts before the window (a shared link, say) goes to the API as asked.
    if (!insideWindow && !wholeGame) return this.request(gameId, checked);
    return applyLoadParams(await this.windowRows(gameId, window), checked);
  }

  private windowRows(gameId: string, window: LoadParams): Promise<readonly LeafRow[]> {
    const key = `${gameId}:${window.from}:${window.to}`;
    const cached = this.windows.get(key);
    if (cached && this.now() - cached.at < WINDOW_TTL_MS) return cached.rows;
    const entry = {
      at: this.now(),
      rows: this.request(gameId, window).catch((error: unknown) => {
        // Only this attempt is dropped: a newer one may already have replaced it.
        if (this.windows.get(key) === entry) this.windows.delete(key);
        throw error;
      }),
    };
    this.windows.set(key, entry);
    return entry.rows;
  }

  private async request(gameId: string, params: LoadParams): Promise<readonly LeafRow[]> {
    let reply: { status: number; body: unknown };
    try {
      reply = await this.options.fetchJson(reportUrl(gameId, params));
    } catch {
      throw new DataLoadError("UPSTREAM", "the report server could not be reached");
    }
    return rowsOf(reply);
  }
}
