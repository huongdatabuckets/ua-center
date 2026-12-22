// Minimal MCP client over Streamable HTTP (JSON-RPC 2.0): initialize once, then tools/call. Only what the app
// needs from the Databuckets MCP server. Server only: requests carry the MCP token; errors and logs never do.
import "server-only";
import { DataLoadError } from "../types";

export type FetchFn = (url: string, init: RequestInit) => Promise<Response>;
export type SleepFn = (ms: number) => Promise<void>;

export interface McpSessionOptions {
  readonly url: string;
  readonly token: string;
  readonly fetchFn?: FetchFn;
  readonly sleep?: SleepFn;
}

export interface McpSession {
  /** Calls a tool and returns its JSON result (structuredContent, else the parsed text content). */
  callTool(name: string, args: Record<string, unknown>): Promise<unknown>;
}

const PROTOCOL_VERSION = "2025-06-18";
const CLIENT_INFO = { name: "ua-center", version: "1.0.0" };
const HTTP_TOO_MANY_REQUESTS = 429;
/** A 429 asking to wait up to this long is retried once; a longer wait goes back to the user as RATE_LIMITED. */
const MAX_RETRY_WAIT_SECONDS = 20;
const DEFAULT_RETRY_SECONDS = 5;
/** run_query on a leaf-level insight can take a while; past this the request is dropped. */
const REQUEST_TIMEOUT_MS = 180_000;
/** Upstream error text shown to the user is cut to this length. */
const MAX_MESSAGE_LENGTH = 300;

/** The token can also write on Databuckets; the app only ever runs a query and reads its result. */
const ALLOWED_TOOLS: ReadonlySet<string> = new Set(["run_query", "fetch_results"]);

const defaultSleep: SleepFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const short = (text: string) => (text.length > MAX_MESSAGE_LENGTH ? `${text.slice(0, MAX_MESSAGE_LENGTH)}…` : text);

function requireHttps(text: string): string {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new DataLoadError("UPSTREAM", "DATABUCKETS_MCP_URL is not a valid URL");
  }
  if (url.protocol !== "https:") throw new DataLoadError("UPSTREAM", "DATABUCKETS_MCP_URL must use https");
  return url.toString();
}

/** The JSON-RPC message with this id, from a JSON body or a text/event-stream body. */
export function readRpcMessage(contentType: string, body: string, id: number): unknown {
  const candidates: unknown[] = [];
  if (contentType.includes("text/event-stream")) {
    for (const event of body.split(/\r?\n\r?\n/)) {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice("data:".length).trimStart())
        .join("\n");
      if (data !== "") candidates.push(JSON.parse(data));
    }
  } else {
    const parsed: unknown = JSON.parse(body);
    candidates.push(...(Array.isArray(parsed) ? parsed : [parsed]));
  }
  return candidates.find((message) => isObject(message) && message.id === id);
}

/** A tool result's JSON: structuredContent when given, else the first text content parsed as JSON. */
export function readToolResult(name: string, result: unknown): unknown {
  if (!isObject(result)) throw new DataLoadError("UPSTREAM", `Databuckets MCP ${name} returned no result`);
  const text = Array.isArray(result.content)
    ? result.content.filter((part) => isObject(part) && part.type === "text").map((part) => String((part as { text?: unknown }).text ?? "")).join("\n")
    : "";
  if (result.isError === true) throw new DataLoadError("UPSTREAM", `Databuckets MCP ${name} failed: ${short(text || "no details")}`);
  if (isObject(result.structuredContent)) return result.structuredContent;
  try {
    return JSON.parse(text);
  } catch {
    throw new DataLoadError("UPSTREAM", `Databuckets MCP ${name} returned a result that is not JSON`);
  }
}

function retryAfterSeconds(response: Response): number {
  const seconds = Number(response.headers.get("Retry-After"));
  return Math.ceil(Number.isFinite(seconds) && seconds >= 0 && response.headers.has("Retry-After") ? seconds : DEFAULT_RETRY_SECONDS);
}

const rateLimited = (seconds: number) => new DataLoadError("RATE_LIMITED", `Databuckets is busy, try again in ${seconds} s`);

export async function createMcpSession({ url, token, fetchFn = fetch, sleep = defaultSleep }: McpSessionOptions): Promise<McpSession> {
  const endpoint = requireHttps(url);
  let sessionId: string | null = null;
  let nextId = 1;

  async function send(message: unknown): Promise<Response> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
      "MCP-Protocol-Version": PROTOCOL_VERSION,
    };
    if (sessionId) headers["Mcp-Session-Id"] = sessionId;
    try {
      return await fetchFn(endpoint, { method: "POST", headers, body: JSON.stringify(message), cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch {
      throw new DataLoadError("UPSTREAM", "Databuckets MCP could not be reached");
    }
  }

  /** POSTs once, and once more after a short 429 wait. */
  async function post(message: unknown): Promise<Response> {
    let response = await send(message);
    if (response.status === HTTP_TOO_MANY_REQUESTS) {
      const wait = retryAfterSeconds(response);
      if (wait > MAX_RETRY_WAIT_SECONDS) throw rateLimited(wait);
      await sleep(wait * 1000);
      response = await send(message);
      if (response.status === HTTP_TOO_MANY_REQUESTS) throw rateLimited(retryAfterSeconds(response));
    }
    if (response.status === 401 || response.status === 403) {
      throw new DataLoadError("UPSTREAM", `Databuckets MCP refused the token (HTTP ${response.status})`);
    }
    if (!response.ok) throw new DataLoadError("UPSTREAM", `Databuckets MCP failed with HTTP ${response.status}`);
    return response;
  }

  async function request(method: string, params: Record<string, unknown>): Promise<unknown> {
    const id = nextId++;
    const response = await post({ jsonrpc: "2.0", id, method, params });
    sessionId = response.headers.get("Mcp-Session-Id") ?? sessionId;
    let message: unknown;
    try {
      message = readRpcMessage(response.headers.get("Content-Type") ?? "", await response.text(), id);
    } catch {
      throw new DataLoadError("UPSTREAM", `Databuckets MCP ${method} returned invalid JSON`);
    }
    if (!isObject(message)) throw new DataLoadError("UPSTREAM", `Databuckets MCP ${method} returned no answer`);
    if (isObject(message.error)) throw new DataLoadError("UPSTREAM", `Databuckets MCP ${method} failed: ${short(String(message.error.message ?? "unknown error"))}`);
    return message.result;
  }

  await request("initialize", { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: CLIENT_INFO });
  await post({ jsonrpc: "2.0", method: "notifications/initialized" });

  return {
    async callTool(name, args) {
      if (!ALLOWED_TOOLS.has(name)) throw new DataLoadError("UNSUPPORTED", `the app does not call the Databuckets tool "${name}"`);
      return readToolResult(name, await request("tools/call", { name, arguments: args }));
    },
  };
}
