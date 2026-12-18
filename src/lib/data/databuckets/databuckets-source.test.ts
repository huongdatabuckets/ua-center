import Papa from "papaparse";
import { describe, expect, test, vi } from "vitest";
import { INSIGHT_81523_LIKE } from "../../../../tests/fixtures/databuckets-insight.ts";
import { makeSyntheticLeaves, toCsv } from "../../../../tests/fixtures/synthetic.ts";
import type { GameInfo } from "../types";
import type { DatabucketsQueryModel } from "./bind-variables";
import type { DatabucketsClient } from "./client";
import { DatabucketsSource, extractQueryModel, splitRange } from "./databuckets-source";

const GAME: GameInfo = {
  id: "slicemaster",
  name: "Slice Master",
  bundle: "com.sg.slice.master.drop.fest.jam",
  platform: "android",
  publisher: "Super Game",
  orgId: 10064,
  insightId: 81523,
  files: [],
};

const CSV = toCsv(
  makeSyntheticLeaves({
    seed: 3,
    lastDate: 20261217,
    days: 5,
    networks: [
      { network: "applovin", campaigns: ["AL_US"] },
      { network: "unity", campaigns: ["UN_ALL"] },
    ],
    countries: ["US"],
  }),
);

/** The CSV as the { columns, rows } table fetch_results returns. */
function toTable(csv: string) {
  const [columns = [], ...rows] = Papa.parse<string[]>(csv.trim()).data;
  return { columns, rows, truncated: false, totalRows: rows.length };
}

function setup(csv = CSV) {
  const client: DatabucketsClient = { runQuery: vi.fn(async () => toTable(csv)) };
  const loadQuery = vi.fn(async () => INSIGHT_81523_LIKE.query as DatabucketsQueryModel);
  return { client, loadQuery, source: new DatabucketsSource([GAME], client, loadQuery) };
}

describe("extractQueryModel", () => {
  test("returns the saved insight's query", () => {
    expect(extractQueryModel(INSIGHT_81523_LIKE)).toBe(INSIGHT_81523_LIKE.query);
    expect(extractQueryModel({ insight_id: 81523, query: INSIGHT_81523_LIKE.query }, 81523)).toBe(INSIGHT_81523_LIKE.query);
  });

  test("refuses a query saved from another insight", () => {
    expect(() => extractQueryModel({ insight_id: 1, query: INSIGHT_81523_LIKE.query }, 81523)).toThrow(/insight 1, not 81523/);
  });

  test.each([[null], [{}], [{ query: "x" }], [{ query: { steps: [] } }]])("rejects %j as UNSUPPORTED", (saved) => {
    expect(() => extractQueryModel(saved)).toThrow(expect.objectContaining({ code: "UNSUPPORTED" }));
  });
});

describe("DatabucketsSource", () => {
  test("listGames returns the configured games", async () => {
    expect(await setup().source.listGames()).toEqual([GAME]);
  });

  test("binds the request into the game's query and runs it once", async () => {
    const { client, loadQuery, source } = setup();

    await source.load("slicemaster", { from: 20261214, to: 20261217, network: ["unity"] });

    expect(loadQuery).toHaveBeenCalledWith(GAME);
    const [query, options] = vi.mocked(client.runQuery).mock.calls[0]!;
    expect(options).toEqual({ orgId: 10064, title: "UA Center · Slice Master 20261214-20261217" });
    const values = query.variable_values as Record<string, { string_values?: string[]; number_values?: number[] }>;
    expect(values.Network!.string_values).toEqual(["unity"]);
    expect(values["Install Range"]!.number_values).toEqual([20261214, 20261217]);
    expect(values["Store fee %"]!.number_values).toEqual([0]);
  });

  test("returns the result rows as leaf rows, kept to the requested range and filters", async () => {
    const rows = await setup().source.load("slicemaster", { from: 20261216, to: 20261217, network: ["unity"] });

    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.network === "unity" && r.date >= 20261216)).toBe(true);
    expect(typeof rows[0]!.costs).toBe("number");
  });

  test("a result without the expected columns fails like a bad CSV export", async () => {
    await expect(setup("a,b\n1,2\n").source.load("slicemaster", { from: 20261216, to: 20261217 })).rejects.toMatchObject({
      code: "MISSING_COLUMNS",
    });
  });

  test("validates params and game before calling Databuckets", async () => {
    const { client, source } = setup();

    await expect(source.load("slicemaster", { from: 20261217, to: 20261129 })).rejects.toMatchObject({ code: "INVALID_PARAMS" });
    await expect(source.load("other", { from: 20261129, to: 20261217 })).rejects.toMatchObject({ code: "GAME_NOT_FOUND" });
    expect(client.runQuery).not.toHaveBeenCalled();
  });
});

describe("splitRange", () => {
  test("cuts a range into consecutive parts across month ends", () => {
    expect(splitRange({ from: 20261129, to: 20261205 }, 3)).toEqual([
      { from: 20261129, to: 20261201 },
      { from: 20261202, to: 20261204 },
      { from: 20261205, to: 20261205 },
    ]);
  });
});

describe("DatabucketsSource with results over the row cap", () => {
  const KEPT = 4;
  const installRange = (query: DatabucketsQueryModel) =>
    (query.variable_values as Record<string, { number_values?: number[] }>)["Install Range"]!.number_values as [number, number];

  /** A client that keeps at most KEPT rows per result, like Databuckets does. */
  function cappedSetup() {
    const table = toTable(CSV);
    const dateAt = table.columns.indexOf("date");
    const client: DatabucketsClient = {
      runQuery: vi.fn(async (query: DatabucketsQueryModel) => {
        const [from, to] = installRange(query);
        const rows = table.rows.filter((row) => Number(row[dateAt]) >= from && Number(row[dateAt]) <= to);
        return { columns: table.columns, rows: rows.slice(0, KEPT), truncated: rows.length > KEPT, totalRows: rows.length };
      }),
    };
    const loadQuery = vi.fn(async () => INSIGHT_81523_LIKE.query as DatabucketsQueryModel);
    return { client, source: new DatabucketsSource([GAME], client, loadQuery) };
  }

  test("splits the range by date until every part fits, and returns every row once", async () => {
    const { client, source } = cappedSetup();

    const rows = await source.load("slicemaster", { from: 20261213, to: 20261217 });

    expect(rows).toHaveLength(10);
    expect(new Set(rows.map((r) => `${r.network}:${r.date}`)).size).toBe(10);
    const ranges = vi.mocked(client.runQuery).mock.calls.map(([query]) => installRange(query));
    expect(ranges[0]).toEqual([20261213, 20261217]);
    expect(ranges.length).toBeGreaterThan(1);
  });

  test("one day over the cap is an error, not a silent cut", async () => {
    const { client, source } = cappedSetup();
    vi.mocked(client.runQuery).mockImplementation(async () => ({ columns: ["network"], rows: [["unity"]], truncated: true, totalRows: 5000 }));

    await expect(source.load("slicemaster", { from: 20261217, to: 20261217 })).rejects.toThrow(/one day \(20261217\) has 5000 rows/);
  });
});

describe("DatabucketsSource when a key step comes out empty", () => {
  test("reruns once without the empty step's keys and returns the rows", async () => {
    const good = toTable(CSV);
    const runQuery = vi
      .fn<DatabucketsClient["runQuery"]>()
      .mockResolvedValueOnce({ columns: [], rows: [], truncated: false, totalRows: 0, stepRows: Array.from({ length: 30 }, (_, i) => (i === 23 ? 0 : 1)) })
      .mockResolvedValueOnce(good);
    const loadQuery = vi.fn(async () => (await import("../../../../queries/slicemaster.json")).default.query as DatabucketsQueryModel);
    const source = new DatabucketsSource([GAME], { runQuery }, loadQuery);

    const rows = await source.load("slicemaster", { from: 20261213, to: 20261217 });

    expect(rows.length).toBe(good.rows.length);
    expect(runQuery).toHaveBeenCalledTimes(2);
    const retried = runQuery.mock.calls[1]![0] as unknown as { steps: { select_items: { alias?: string }[] }[] };
    expect(retried.steps[25]!.select_items.map((i) => i.alias)).not.toContain("k5");
  });

  test("an empty table with no empty key step splits the range; days still empty have no rows", async () => {
    const runQuery = vi.fn<DatabucketsClient["runQuery"]>(async () => ({ columns: [], rows: [], truncated: false, totalRows: 0, stepRows: [1, 1] }));
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(async () => INSIGHT_81523_LIKE.query as DatabucketsQueryModel));

    expect(await source.load("slicemaster", { from: 20261216, to: 20261217 })).toEqual([]);
    expect(runQuery).toHaveBeenCalledTimes(3);
  });

  test("a range whose key list is too long (empty table) is split until each part returns rows", async () => {
    const good = toTable(CSV);
    const dateAt = good.columns.indexOf("date");
    const runQuery = vi.fn<DatabucketsClient["runQuery"]>(async (query) => {
      const [from, to] = (query.variable_values as Record<string, { number_values?: number[] }>)["Install Range"]!.number_values as [number, number];
      if (to - from >= 2) return { columns: [], rows: [], truncated: false, totalRows: 0, stepRows: [1, 1] };
      const rows = good.rows.filter((row) => Number(row[dateAt]) >= from && Number(row[dateAt]) <= to);
      return { columns: good.columns, rows, truncated: false, totalRows: rows.length };
    });
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(async () => INSIGHT_81523_LIKE.query as DatabucketsQueryModel));

    const rows = await source.load("slicemaster", { from: 20261213, to: 20261217 });

    expect(rows).toHaveLength(good.rows.length);
  });
});
