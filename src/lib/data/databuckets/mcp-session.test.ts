import { describe, expect, test, vi } from "vitest";
import { createMcpSession, readRpcMessage, readToolResult, type FetchFn } from "./mcp-session";

const URL_ = "https://mcp.example.test/mcp";
const TOKEN = "secret-token-123";

type Rpc = { id?: number; method: string; params?: Record<string, unknown> };
type Reply = { status?: number; body?: unknown; sse?: boolean; headers?: Record<string, string> };

/** A fake MCP server: answers initialize, accepts the initialized notification, and hands tools/call to `onTool`. */
function fakeServer(onTool: (name: string, args: Record<string, unknown>) => Reply) {
  const calls: { headers: Record<string, string>; message: Rpc }[] = [];
  const fetchFn = vi.fn<FetchFn>(async (_url, init) => {
    const message = JSON.parse(String(init.body)) as Rpc;
    calls.push({ headers: init.headers as Record<string, string>, message });
    if (message.method === "notifications/initialized") return new Response(null, { status: 202 });
    const reply: Reply =
      message.method === "initialize"
        ? { body: { protocolVersion: "2025-06-18", capabilities: {} }, headers: { "Mcp-Session-Id": "s-1" } }
        : onTool(String(message.params?.name), (message.params?.arguments ?? {}) as Record<string, unknown>);
    if (reply.status && reply.status !== 200) return new Response("{}", { status: reply.status, headers: reply.headers });
    const json = JSON.stringify({ jsonrpc: "2.0", id: message.id, ...(reply.body && "error" in (reply.body as object) ? reply.body as object : { result: reply.body }) });
    return reply.sse
      ? new Response(`event: message\ndata: ${json}\n\n`, { headers: { "Content-Type": "text/event-stream", ...reply.headers } })
      : new Response(json, { headers: { "Content-Type": "application/json", ...reply.headers } });
  });
  return { fetchFn, calls };
}

const textResult = (value: unknown) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

describe("readRpcMessage", () => {
  test("finds the message by id in an event stream", () => {
    const body = 'data: {"jsonrpc":"2.0","method":"notifications/progress"}\n\ndata: {"jsonrpc":"2.0","id":2,"result":{"ok":true}}\n\n';
    expect(readRpcMessage("text/event-stream", body, 2)).toEqual({ jsonrpc: "2.0", id: 2, result: { ok: true } });
  });

  test("reads a plain JSON body", () => {
    expect(readRpcMessage("application/json", '{"jsonrpc":"2.0","id":1,"result":{}}', 1)).toMatchObject({ id: 1 });
  });
});

describe("readToolResult", () => {
  test("prefers structuredContent, else parses the text", () => {
    expect(readToolResult("t", { structuredContent: { a: 1 }, content: [] })).toEqual({ a: 1 });
    expect(readToolResult("t", textResult({ b: 2 }))).toEqual({ b: 2 });
  });

  test("a tool error becomes UPSTREAM with its text", () => {
    expect(() => readToolResult("run_query", { isError: true, content: [{ type: "text", text: "bad step" }] })).toThrow(
      expect.objectContaining({ code: "UPSTREAM", message: "Databuckets MCP run_query failed: bad step" }),
    );
  });
});

describe("createMcpSession", () => {
  test("initializes, then calls tools with the bearer token and the session id", async () => {
    const { fetchFn, calls } = fakeServer(() => ({ body: textResult({ result_id: "r1" }), sse: true }));

    const session = await createMcpSession({ url: URL_, token: TOKEN, fetchFn });
    const result = await session.callTool("run_query", { query: {} });

    expect(result).toEqual({ result_id: "r1" });
    expect(calls.map((c) => c.message.method)).toEqual(["initialize", "notifications/initialized", "tools/call"]);
    expect(calls[2]!.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(calls[2]!.headers["Mcp-Session-Id"]).toBe("s-1");
  });

  test("calls only the two read tools, never another tool the token would allow", async () => {
    const { fetchFn, calls } = fakeServer(() => ({ body: textResult({}), sse: true }));
    const session = await createMcpSession({ url: URL_, token: TOKEN, fetchFn });

    await expect(session.callTool("save_insight", {})).rejects.toMatchObject({ code: "UNSUPPORTED" });
    await session.callTool("fetch_results", { result_id: "r1" });

    expect(calls.filter((c) => c.message.method === "tools/call").map((c) => c.message.params?.name)).toEqual(["fetch_results"]);
  });

  test("refuses a non-https endpoint before sending the token", async () => {
    const { fetchFn } = fakeServer(() => ({ body: {} }));
    await expect(createMcpSession({ url: "http://mcp.example.test/mcp", token: TOKEN, fetchFn })).rejects.toThrow(/https/);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  test("a refused token says so without echoing it", async () => {
    const fetchFn = vi.fn<FetchFn>(async () => new Response("{}", { status: 401 }));
    const error = await createMcpSession({ url: URL_, token: TOKEN, fetchFn }).catch((e: Error) => e);
    expect(error).toMatchObject({ code: "UPSTREAM", message: "Databuckets MCP refused the token (HTTP 401)" });
    expect(String((error as Error).message)).not.toContain(TOKEN);
  });

  test("a JSON-RPC error becomes UPSTREAM", async () => {
    const { fetchFn } = fakeServer(() => ({ body: { error: { code: -32602, message: "unknown tool" } } }));
    const session = await createMcpSession({ url: URL_, token: TOKEN, fetchFn });
    await expect(session.callTool("run_query", {})).rejects.toMatchObject({ code: "UPSTREAM", message: "Databuckets MCP tools/call failed: unknown tool" });
  });

  test("a short 429 is waited out and retried once", async () => {
    let busy = true;
    const { fetchFn } = fakeServer(() => {
      if (busy) {
        busy = false;
        return { status: 429, headers: { "Retry-After": "3" } };
      }
      return { body: textResult({ ok: 1 }) };
    });
    const sleep = vi.fn(async () => {});
    const session = await createMcpSession({ url: URL_, token: TOKEN, fetchFn, sleep });

    expect(await session.callTool("run_query", {})).toEqual({ ok: 1 });
    expect(sleep).toHaveBeenCalledWith(3000);
  });

  test("a long 429 goes back to the user as RATE_LIMITED", async () => {
    const { fetchFn } = fakeServer(() => ({ status: 429, headers: { "Retry-After": "60" } }));
    const session = await createMcpSession({ url: URL_, token: TOKEN, fetchFn });
    await expect(session.callTool("run_query", {})).rejects.toMatchObject({ code: "RATE_LIMITED", message: "Databuckets is busy, try again in 60 s" });
  });

  test("a network failure becomes UPSTREAM", async () => {
    const fetchFn = vi.fn<FetchFn>(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(createMcpSession({ url: URL_, token: TOKEN, fetchFn })).rejects.toMatchObject({ code: "UPSTREAM", message: "Databuckets MCP could not be reached" });
  });
});
