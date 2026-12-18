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

export interface RunOptions {
  readonly orgId?: number;
  /** Catalog title on Databuckets, so runs from the app can be found with search_results. */
  readonly title: string;
}

export interface DatabucketsClient {
  runQuery(query: DatabucketsQueryModel, options: RunOptions): Promise<ResultTable>;
}

/** fetch_results returns at most this many rows per call. */
const PAGE_SIZE = 200;
/** Pages read at the same time once the total row count is known. */
const PAGE_CONCURRENCY = 4;
/** A leaf table this large means the query is wrong (or the range far too long): stop rather than page forever. */
const MAX_ROWS = 200_000;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

interface Page extends ResultTable {
  readonly total: number | null;
  readonly nextOffset: number | null;
}

type FetchPage = (offset: number) => Promise<Page>;

function readPage(payload: unknown): Page {
  if (!isObject(payload) || !Array.isArray(payload.columns) || !Array.isArray(payload.rows)) {
    throw new DataLoadError("UPSTREAM", "Databuckets MCP fetch_results returned no table");
  }
  const rows = payload.rows.filter((row): row is unknown[] => Array.isArray(row));
  if (rows.length !== payload.rows.length) throw new DataLoadError("UPSTREAM", "Databuckets MCP fetch_results returned a malformed row");
  return {
    columns: payload.columns.map(String),
    rows,
    total: typeof payload.total_rows === "number" ? payload.total_rows : null,
    nextOffset: typeof payload.next_offset === "number" ? payload.next_offset : null,
  };
}

const sameColumns = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((column, i) => column === b[i]);

/** Runs async tasks with at most `limit` in flight; results keep the order of `tasks`. */
async function inBatches<T>(tasks: readonly (() => Promise<T>)[], limit: number): Promise<T[]> {
  const results: T[] = [];
  for (let start = 0; start < tasks.length; start += limit) {
    results.push(...(await Promise.all(tasks.slice(start, start + limit).map((task) => task()))));
  }
  return results;
}

async function parallelPages(total: number, fetchPage: FetchPage): Promise<Page[]> {
  if (total > MAX_ROWS) throw new DataLoadError("UPSTREAM", `the query returned ${total} rows, more than ${MAX_ROWS}; shorten the date range`);
  const offsets: number[] = [];
  for (let offset = PAGE_SIZE; offset < total; offset += PAGE_SIZE) offsets.push(offset);
  return inBatches(offsets.map((offset) => () => fetchPage(offset)), PAGE_CONCURRENCY);
}

/** Without a total row count, follows next_offset one page at a time. */
async function followPages(first: Page, fetchPage: FetchPage): Promise<Page[]> {
  const pages: Page[] = [];
  let read = first.rows.length;
  let next = first.nextOffset;
  while (next !== null) {
    if (next < read || read > MAX_ROWS) throw new DataLoadError("UPSTREAM", "Databuckets MCP paging did not move forward");
    const page = await fetchPage(next);
    if (page.rows.length === 0) break;
    pages.push(page);
    read += page.rows.length;
    next = page.nextOffset;
  }
  return pages;
}

function joinPages(pages: readonly Page[]): ResultTable {
  const [first] = pages;
  if (!first) throw new DataLoadError("UPSTREAM", "Databuckets MCP returned no page");
  if (pages.some((page) => !sameColumns(page.columns, first.columns))) {
    throw new DataLoadError("UPSTREAM", "Databuckets MCP pages disagree on the columns");
  }
  const rows = pages.flatMap((page) => page.rows);
  if (first.total !== null && rows.length !== first.total) {
    throw new DataLoadError("UPSTREAM", `Databuckets MCP returned ${rows.length} of ${first.total} rows`);
  }
  return { columns: first.columns, rows };
}

export function createDatabucketsClient({ url, token, fetchFn, sleep }: DatabucketsClientOptions): DatabucketsClient {
  return {
    async runQuery(query, { orgId, title }) {
      const session = await createMcpSession({ url, token, fetchFn, sleep });
      const orgArgument = orgId === undefined ? {} : { org_id: orgId };
      const run = await session.callTool("run_query", { query, title, skip_save: true, ...orgArgument });
      const resultId = isObject(run) ? run.result_id : undefined;
      if (typeof resultId !== "string" || resultId === "") throw new DataLoadError("UPSTREAM", "Databuckets MCP run_query returned no result_id");

      const fetchPage: FetchPage = async (offset) =>
        readPage(await session.callTool("fetch_results", { result_id: resultId, section: "data", offset, limit: PAGE_SIZE }));
      const first = await fetchPage(0);
      const rest = first.total === null ? await followPages(first, fetchPage) : await parallelPages(first.total, fetchPage);
      return joinPages([first, ...rest]);
    },
  };
}
