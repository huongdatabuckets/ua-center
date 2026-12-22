// Databuckets MCP client (docs/DATA.md "Phase 2"): runs the insight QueryModel with the run_query tool and reads the
// whole result with fetch_results. Server only: it holds the MCP token. Errors never carry the token.
import "server-only";
import { DataLoadError } from "../types";
import type { DatabucketsQueryModel } from "./bind-variables";
import { createMcpSession, type FetchFn, type SleepFn } from "./mcp-session";

export type { FetchFn, SleepFn } from "./mcp-session";

export interface DatabucketsClientOptions {
  /** Databuckets MCP endpoint (DATABUCKETS_MCP_URL), e.g. https://a0.databuckets.com/mcp. */
  readonly url: string;
  /** MCP token of the organization (DATABUCKETS_MCP_TOKEN), sent as Authorization: Bearer. */
  readonly token: string;
  readonly fetchFn?: FetchFn;
  readonly sleep?: SleepFn;
}

export interface ResultTable {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
}

/** A run's rows; `truncated` when Databuckets kept fewer rows than the query produced (the caller splits the range). */
export interface RunResult extends ResultTable {
  readonly truncated: boolean;
  /** Rows the query produced (may be more than `rows` when truncated). */
  readonly totalRows: number;
  /** Rows of each step, read only when the result has no columns at all (to see which step came out empty). */
  readonly stepRows?: readonly number[];
}

export interface RunOptions {
  readonly orgId?: number;
  /** Catalog title on Databuckets, so runs from the app can be found with search_results. */
  readonly title: string;
}

export interface DatabucketsClient {
  runQuery(query: DatabucketsQueryModel, options: RunOptions): Promise<RunResult>;
}

/** Rows asked for per fetch_results call. The server may send fewer (wide tables come about 65 at a time). */
const PAGE_SIZE = 200;
/** Guards against a server that never ends the paging. */
const MAX_PAGES = 1_000;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

interface Page extends ResultTable {
  readonly total: number | null;
  readonly available: number | null;
  readonly nextOffset: number | null;
  /** Databuckets says it kept only part of the result. */
  readonly cut: boolean;
}

const readCount = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

function readPage(payload: unknown): Page {
  if (!isObject(payload) || !Array.isArray(payload.columns) || !Array.isArray(payload.rows)) {
    throw new DataLoadError("UPSTREAM", "Databuckets MCP fetch_results returned no table");
  }
  const rows = payload.rows.filter((row): row is unknown[] => Array.isArray(row));
  if (rows.length !== payload.rows.length) throw new DataLoadError("UPSTREAM", "Databuckets MCP fetch_results returned a malformed row");
  return {
    columns: payload.columns.map(String),
    rows,
    total: readCount(payload.total_rows),
    available: readCount(payload.rows_available),
    nextOffset: readCount(payload.next_offset),
    cut: payload.backend_preview_truncated === true,
  };
}

const sameColumns = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((column, i) => column === b[i]);

/** Row count of each step from fetch_results metadata: steps = [["Step", "Results", …], ["Step 0", n, …], …]. */
export function readStepRows(payload: unknown): number[] | undefined {
  const steps = isObject(payload) && isObject(payload.metadata) ? payload.metadata.steps : undefined;
  if (!Array.isArray(steps) || !Array.isArray(steps[0])) return undefined;
  const at = (steps[0] as unknown[]).indexOf("Results");
  if (at < 0) return undefined;
  const counts = steps.slice(1).map((row) => (Array.isArray(row) ? Number(row[at]) : Number.NaN));
  return counts.every(Number.isFinite) ? counts : undefined;
}

/** Reads every kept row, following next_offset (pages are as long as the server makes them). */
async function readAllPages(fetchPage: (offset: number) => Promise<Page>): Promise<RunResult> {
  const first = await fetchPage(0);
  const rows = [...first.rows];
  let next = first.nextOffset;
  for (let pages = 1; next !== null; pages += 1) {
    if (next !== rows.length || pages > MAX_PAGES) throw new DataLoadError("UPSTREAM", "Databuckets MCP paging did not line up");
    const page = await fetchPage(next);
    if (!sameColumns(page.columns, first.columns)) throw new DataLoadError("UPSTREAM", "Databuckets MCP pages disagree on the columns");
    if (page.rows.length === 0) break;
    rows.push(...page.rows);
    next = page.nextOffset;
  }
  const kept = first.available ?? first.total ?? rows.length;
  if (rows.length < kept) throw new DataLoadError("UPSTREAM", `Databuckets MCP returned ${rows.length} of ${kept} rows`);
  const counted = Math.max(first.total ?? rows.length, rows.length);
  // A result flagged as cut without a total is still cut: report one row more than was read so the caller splits it.
  const totalRows = first.cut && counted === rows.length ? rows.length + 1 : counted;
  return { columns: first.columns, rows, truncated: totalRows > rows.length, totalRows };
}

export function createDatabucketsClient({ url, token, fetchFn, sleep }: DatabucketsClientOptions): DatabucketsClient {
  return {
    async runQuery(query, { orgId, title }) {
      const session = await createMcpSession({ url, token, fetchFn, sleep });
      const orgArgument = orgId === undefined ? {} : { org_id: orgId };
      const run = await session.callTool("run_query", { query, title, skip_save: true, ...orgArgument });
      const resultId = isObject(run) ? run.result_id : undefined;
      if (typeof resultId !== "string" || resultId === "") throw new DataLoadError("UPSTREAM", "Databuckets MCP run_query returned no result_id");

      const result = await readAllPages(async (offset) =>
        readPage(await session.callTool("fetch_results", { result_id: resultId, section: "data", offset, limit: PAGE_SIZE })),
      );
      if (result.columns.length > 0) return result;
      const stepRows = readStepRows(await session.callTool("fetch_results", { result_id: resultId, section: "metadata" }));
      return stepRows ? { ...result, stepRows } : result;
    },
  };
}
