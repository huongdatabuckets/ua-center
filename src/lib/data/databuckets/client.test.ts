import { beforeEach, describe, expect, test, vi } from "vitest";
import { createDatabucketsClient, readStepRows } from "./client";
import type { DatabucketsQueryModel } from "./bind-variables";
import { createMcpSession, type McpSession } from "./mcp-session";

vi.mock("./mcp-session", () => ({ createMcpSession: vi.fn() }));

const QUERY = { steps: [], variable_values: {} } as unknown as DatabucketsQueryModel;
const COLUMNS = ["network", "date"];
/** Measured on the real server for the ~120-column leaf table. */
const SERVER_PAGE = 65;
const SERVER_KEEPS = 1000;

/** A session whose result has `total` rows; pages and caps them like the real server. */
function sessionWith(total: number, options: { columnsAt?: (offset: number) => string[]; nextAt?: (offset: number, count: number) => number | null } = {}) {
  const available = Math.min(total, SERVER_KEEPS);
  const callTool = vi.fn<McpSession["callTool"]>(async (name, args) => {
    if (name === "run_query") return { result_id: "r-1" };
    const offset = Number(args.offset);
    const count = Math.max(0, Math.min(SERVER_PAGE, Number(args.limit), available - offset));
    const rows = Array.from({ length: count }, (_, i) => ["unity", offset + i]);
    const next = options.nextAt ? options.nextAt(offset, count) : offset + count < available ? offset + count : null;
    return {
      columns: options.columnsAt?.(offset) ?? COLUMNS,
      rows,
      next_offset: next,
      rows_available: available,
      total_rows: total,
      backend_preview_truncated: total > available,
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
  test("runs the query once, then follows next_offset through pages of whatever size the server sends", async () => {
    const callTool = sessionWith(150);

    const result = await client().runQuery(QUERY, { orgId: 10064, title: "UA Center · test" });

    expect(callTool.mock.calls[0]).toEqual(["run_query", { query: QUERY, title: "UA Center · test", skip_save: true, org_id: 10064 }]);
    expect(callTool.mock.calls.slice(1).map(([, args]) => args.offset)).toEqual([0, 65, 130]);
    expect(result.rows.map((row) => row[1])).toEqual(Array.from({ length: 150 }, (_, i) => i));
    expect(result).toMatchObject({ columns: COLUMNS, truncated: false, totalRows: 150 });
  });

  test("a result over what the server keeps comes back marked truncated", async () => {
    sessionWith(1069);
    const result = await client().runQuery(QUERY, { title: "x" });
    expect(result.rows).toHaveLength(1000);
    expect(result).toMatchObject({ truncated: true, totalRows: 1069 });
  });

  test("leaves org_id out when the game has none", async () => {
    const callTool = sessionWith(1);
    await client().runQuery(QUERY, { title: "x" });
    expect(callTool.mock.calls[0]![1]).not.toHaveProperty("org_id");
  });

  test("an empty result is an empty table", async () => {
    sessionWith(0);
    expect(await client().runQuery(QUERY, { title: "x" })).toEqual({ columns: COLUMNS, rows: [], truncated: false, totalRows: 0 });
  });

  test("no result_id from run_query is UPSTREAM", async () => {
    vi.mocked(createMcpSession).mockResolvedValue({ callTool: vi.fn(async () => ({ ok: false })) });
    await expect(client().runQuery(QUERY, { title: "x" })).rejects.toMatchObject({ code: "UPSTREAM" });
  });

  test("pages with different columns are refused", async () => {
    sessionWith(100, { columnsAt: (offset) => (offset === 0 ? COLUMNS : ["other", "date"]) });
    await expect(client().runQuery(QUERY, { title: "x" })).rejects.toThrow(/disagree on the columns/);
  });

  test("a next_offset that skips rows is refused", async () => {
    sessionWith(300, { nextAt: (offset, count) => (offset + count < 300 ? offset + 200 : null) });
    await expect(client().runQuery(QUERY, { title: "x" })).rejects.toThrow(/did not line up/);
  });

  test("pages ending before the kept rows are read is UPSTREAM", async () => {
    sessionWith(300, { nextAt: () => null });
    await expect(client().runQuery(QUERY, { title: "x" })).rejects.toThrow(/returned 65 of 300 rows/);
  });

  test("a page that is not a table is UPSTREAM", async () => {
    vi.mocked(createMcpSession).mockResolvedValue({
      callTool: vi.fn(async (name: string) => (name === "run_query" ? { result_id: "r" } : { rows: "nope" })),
    });
    await expect(client().runQuery(QUERY, { title: "x" })).rejects.toThrow(/returned no table/);
  });
});

describe("a result Databuckets flags as cut", () => {
  test("counts as truncated even when no total says so", async () => {
    const callTool = vi.fn<McpSession["callTool"]>(async (name) => {
      if (name === "run_query") return { result_id: "r" };
      return { columns: ["network"], rows: [["unity"], ["applovin"]], next_offset: null, backend_preview_truncated: true };
    });
    vi.mocked(createMcpSession).mockResolvedValue({ callTool });

    expect(await client().runQuery(QUERY, { title: "x" })).toMatchObject({ truncated: true, totalRows: 3 });
  });
});

describe("step rows of an empty result", () => {
  test("an empty result also reads the metadata's step counts", async () => {
    const callTool = vi.fn<McpSession["callTool"]>(async (name, args) => {
      if (name === "run_query") return { result_id: "r" };
      if (args.section === "metadata") return { metadata: { steps: [["Step", "Results", "ResultFile"], ["Step 0", 3, ""], ["Step 1", 0, ""]] } };
      return { columns: [], rows: [], next_offset: null, total_rows: 0 };
    });
    vi.mocked(createMcpSession).mockResolvedValue({ callTool });

    expect(await client().runQuery(QUERY, { title: "x" })).toMatchObject({ columns: [], stepRows: [3, 0] });
  });

  test.each([[null], [{ metadata: {} }], [{ metadata: { steps: [["Step"], ["Step 0", 1]] } }], [{ metadata: { steps: [["Step", "Results"], ["Step 0", "x"]] } }]])(
    "unreadable metadata %j gives no step rows",
    (payload) => {
      expect(readStepRows(payload)).toBeUndefined();
    },
  );
});
