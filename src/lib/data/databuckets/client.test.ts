import { beforeEach, describe, expect, test, vi } from "vitest";
import { createDatabucketsClient } from "./client";
import type { DatabucketsQueryModel } from "./bind-variables";
import { createMcpSession, type McpSession } from "./mcp-session";

vi.mock("./mcp-session", () => ({ createMcpSession: vi.fn() }));

const QUERY = { steps: [], variable_values: {} } as unknown as DatabucketsQueryModel;
const COLUMNS = ["network", "date"];
const PAGE_SIZE = 200;

/** A session whose result has `total` rows; fetch_results pages them like the real server. */
function sessionWith(total: number, options: { withTotal?: boolean; columnsAt?: (offset: number) => string[] } = {}) {
  const callTool = vi.fn<McpSession["callTool"]>(async (name, args) => {
    if (name === "run_query") return { result_id: "r-1" };
    const offset = Number(args.offset);
    const count = Math.max(0, Math.min(PAGE_SIZE, total - offset));
    const rows = Array.from({ length: count }, (_, i) => ["unity", offset + i]);
    const next = offset + count < total ? offset + count : null;
    return {
      columns: options.columnsAt?.(offset) ?? COLUMNS,
      rows,
      next_offset: next,
      ...(options.withTotal === false ? {} : { total_rows: total }),
    };
  });
  vi.mocked(createMcpSession).mockResolvedValue({ callTool });
  return callTool;
}

const client = () => createDatabucketsClient({ url: "https://mcp.example.test/mcp", token: "t" });

beforeEach(() => {
  vi.mocked(createMcpSession).mockReset();
});

describe("createDatabucketsClient.runQuery", () => {
  test("runs the query once, then reads every page in order", async () => {
    const callTool = sessionWith(450);

    const table = await client().runQuery(QUERY, { orgId: 10064, title: "UA Center · test" });

    expect(callTool.mock.calls[0]).toEqual(["run_query", { query: QUERY, title: "UA Center · test", skip_save: true, org_id: 10064 }]);
    const offsets = callTool.mock.calls.slice(1).map(([, args]) => args.offset);
    expect(offsets).toEqual([0, 200, 400]);
    expect(table.columns).toEqual(COLUMNS);
    expect(table.rows).toHaveLength(450);
    expect(table.rows.map((row) => row[1])).toEqual(Array.from({ length: 450 }, (_, i) => i));
  });

  test("leaves org_id out when the game has none", async () => {
    const callTool = sessionWith(1);
    await client().runQuery(QUERY, { title: "x" });
    expect(callTool.mock.calls[0]![1]).not.toHaveProperty("org_id");
  });

  test("follows next_offset when the total is not given", async () => {
    sessionWith(401, { withTotal: false });
    expect((await client().runQuery(QUERY, { title: "x" })).rows).toHaveLength(401);
  });

  test("an empty result is an empty table", async () => {
    sessionWith(0);
    expect(await client().runQuery(QUERY, { title: "x" })).toEqual({ columns: COLUMNS, rows: [] });
  });

  test("no result_id from run_query is UPSTREAM", async () => {
    vi.mocked(createMcpSession).mockResolvedValue({ callTool: vi.fn(async () => ({ ok: false })) });
    await expect(client().runQuery(QUERY, { title: "x" })).rejects.toMatchObject({ code: "UPSTREAM" });
  });

  test("pages with different columns are refused", async () => {
    sessionWith(300, { columnsAt: (offset) => (offset === 0 ? COLUMNS : ["other", "date"]) });
    await expect(client().runQuery(QUERY, { title: "x" })).rejects.toThrow(/disagree on the columns/);
  });

  test("a result over the row limit is refused before paging", async () => {
    const callTool = sessionWith(250_000);
    await expect(client().runQuery(QUERY, { title: "x" })).rejects.toThrow(/shorten the date range/);
    expect(callTool).toHaveBeenCalledTimes(2);
  });

  test("a page that is not a table is UPSTREAM", async () => {
    vi.mocked(createMcpSession).mockResolvedValue({
      callTool: vi.fn(async (name: string) => (name === "run_query" ? { result_id: "r" } : { rows: "nope" })),
    });
    await expect(client().runQuery(QUERY, { title: "x" })).rejects.toThrow(/returned no table/);
  });
});
