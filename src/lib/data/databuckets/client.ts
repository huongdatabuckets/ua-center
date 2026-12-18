// Databuckets REST client (docs/DATA.md "Phase 2"). Server only: it holds the API token.
// Errors carry the endpoint and HTTP status only, never the token or the response body.
import "server-only";
import { DataLoadError } from "../types";
import type { DatabucketsQueryModel } from "./bind-variables";

export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;

export interface DatabucketsClientOptions {
  readonly baseUrl: string;
  readonly token: string;
  readonly fetchFn?: FetchFn;
}

export interface DatabucketsClient {
  getInsight(insightId: number): Promise<unknown>;
  /** Cached result of a query, or null when Databuckets has none (404). */
  getQueryResult(orgId: number, query: DatabucketsQueryModel): Promise<unknown>;
  /** Runs the query without saving it over the insight (skip_save). */
  runInsight(orgId: number, query: DatabucketsQueryModel): Promise<unknown>;
  runInsightCsv(orgId: number, query: DatabucketsQueryModel): Promise<unknown>;
}

const HTTP_NOT_FOUND = 404;

export function createDatabucketsClient({ baseUrl, token, fetchFn = fetch }: DatabucketsClientOptions): DatabucketsClient {
  const base = new URL(baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
  if (base.protocol !== "https:") throw new Error("DATABUCKETS_API_URL must use https");

  async function call(endpoint: string, init: RequestInit, allowNotFound = false): Promise<unknown> {
    const name = endpoint.split("?")[0];
    const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
    let response: Response;
    try {
      response = await fetchFn(new URL(endpoint, base).toString(), { ...init, headers, cache: "no-store" });
    } catch {
      throw new DataLoadError("UPSTREAM", `Databuckets ${name} could not be reached`);
    }
    if (allowNotFound && response.status === HTTP_NOT_FOUND) return null;
    if (!response.ok) throw new DataLoadError("UPSTREAM", `Databuckets ${name} failed with HTTP ${response.status}`);
    try {
      return await response.json();
    } catch {
      throw new DataLoadError("UPSTREAM", `Databuckets ${name} returned invalid JSON`);
    }
  }

  const post = (endpoint: string, body: unknown, allowNotFound = false) =>
    call(endpoint, { method: "POST", body: JSON.stringify(body) }, allowNotFound);
  const runBody = (orgId: number, query: DatabucketsQueryModel) => ({ org_id: orgId, query, skip_save: true, is_extended: false });

  return {
    getInsight: (insightId) => call(`get_insight?insight_id=${encodeURIComponent(insightId)}`, { method: "GET" }),
    getQueryResult: (orgId, query) => post("get_query_result2", { org_id: orgId, query }, true),
    runInsight: (orgId, query) => post("run_insight2", runBody(orgId, query)),
    runInsightCsv: (orgId, query) => post("run_insight2_csv", runBody(orgId, query)),
  };
}
