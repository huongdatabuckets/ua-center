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

const installRange = (query: DatabucketsQueryModel) =>
  (query.variable_values as Record<string, { number_values?: number[] }>)["Install Range"]!.number_values as [number, number];
const SAVED_QUERY = async () => (await import("../../../../queries/slicemaster.json")).default.query as DatabucketsQueryModel;
const LIKE_QUERY = async () => INSIGHT_81523_LIKE.query as DatabucketsQueryModel;
const NO_TABLE = { columns: [], rows: [], truncated: false, totalRows: 0 };
/** Step rows of the saved insight (30 steps) with the given steps empty. */
const stepRowsWithEmpty = (...empty: number[]) => Array.from({ length: 30 }, (_, i) => (empty.includes(i) ? 0 : 1));
const KEY_SOURCE_STEPS = [5, 19, 20, 21, 22, 23, 24];

/** The CSV rows whose install date is inside the query's range, as Databuckets would answer. */
function rowsInRange(query: DatabucketsQueryModel) {
  const table = toTable(CSV);
  const dateAt = table.columns.indexOf("date");
  const [from, to] = installRange(query);
  return { columns: table.columns, rows: table.rows.filter((row) => Number(row[dateAt]) >= from && Number(row[dateAt]) <= to) };
}

describe("DatabucketsSource with results over the row cap", () => {
  const KEPT = 2;

  /** A client that keeps at most KEPT rows per result, like Databuckets does. */
  function cappedSetup() {
    const client: DatabucketsClient = {
      runQuery: vi.fn(async (query: DatabucketsQueryModel) => {
        const { columns, rows } = rowsInRange(query);
        return { columns, rows: rows.slice(0, KEPT), truncated: rows.length > KEPT, totalRows: rows.length };
      }),
    };
    return { client, source: new DatabucketsSource([GAME], client, vi.fn(LIKE_QUERY)) };
  }

  test("splits the range by date until every part fits, and returns every row once", async () => {
    const { client, source } = cappedSetup();

    const rows = await source.load("slicemaster", { from: 20261214, to: 20261217 });

    expect(rows).toHaveLength(8);
    expect(new Set(rows.map((r) => `${r.network}:${r.date}`)).size).toBe(8);
    const ranges = vi.mocked(client.runQuery).mock.calls.map(([query]) => installRange(query));
    expect(ranges[0]).toEqual([20261214, 20261217]);
    expect(ranges.length).toBeGreaterThan(1);
  });

  test("one day over the cap is an error, not a silent cut", async () => {
    const { client, source } = cappedSetup();
    vi.mocked(client.runQuery).mockImplementation(async () => ({ columns: ["network"], rows: [["unity"]], truncated: true, totalRows: 5000 }));

    await expect(source.load("slicemaster", { from: 20261217, to: 20261217 })).rejects.toThrow(/one day \(20261217\) has 5000 rows/);
  });
});

describe("DatabucketsSource on long ranges", () => {
  test("starts a range over four days in four-day parts and returns every row once", async () => {
    const runQuery = vi.fn<DatabucketsClient["runQuery"]>(async (query) => {
      const { columns, rows } = rowsInRange(query);
      return { columns, rows, truncated: false, totalRows: rows.length };
    });
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(LIKE_QUERY));

    const rows = await source.load("slicemaster", { from: 20261213, to: 20261217 });

    expect(rows).toHaveLength(10);
    expect(runQuery.mock.calls.map(([query]) => installRange(query))).toEqual([
      [20261213, 20261216],
      [20261217, 20261217],
    ]);
  });

  test("a part answered twice is refused instead of being counted twice", async () => {
    const whole = toTable(CSV);
    const source = new DatabucketsSource([GAME], { runQuery: vi.fn(async () => whole) }, vi.fn(LIKE_QUERY));

    await expect(source.load("slicemaster", { from: 20261213, to: 20261217 })).rejects.toMatchObject({ code: "DUPLICATE_KEY" });
  });

  test("runs at most three queries at a time", async () => {
    let active = 0;
    let peak = 0;
    const runQuery = vi.fn<DatabucketsClient["runQuery"]>(async (query) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 1));
      active -= 1;
      const { columns, rows } = rowsInRange(query);
      return { columns, rows, truncated: false, totalRows: rows.length };
    });
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(LIKE_QUERY));

    await source.load("slicemaster", { from: 20261101, to: 20261217 });

    expect(runQuery.mock.calls.length).toBe(12);
    expect(peak).toBe(3);
  });

  test("stops starting queries once a part has failed", async () => {
    const runQuery = vi.fn<DatabucketsClient["runQuery"]>(async () => {
      throw new Error("Databuckets is busy");
    });
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(LIKE_QUERY));

    await expect(source.load("slicemaster", { from: 20261101, to: 20261217 })).rejects.toThrow(/busy/);
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect(runQuery.mock.calls.length).toBeLessThanOrEqual(3);
  });

  test("gives up when a report needs more queries than its budget", async () => {
    // Every answer is cut, so every part keeps being split and rerun.
    const runQuery = vi.fn<DatabucketsClient["runQuery"]>(async () => ({ columns: ["network"], rows: [["unity"]], truncated: true, totalRows: 5000 }));
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(LIKE_QUERY));

    await expect(source.load("slicemaster", { from: 20260101, to: 20261217 })).rejects.toMatchObject({ code: "UPSTREAM" });
    expect(runQuery.mock.calls.length).toBeLessThan(24 + 3 * 366);
  });
});

describe("DatabucketsSource when the report comes back with no table", () => {
  test("reruns once without the empty step's keys and returns the rows", async () => {
    const good = toTable(CSV);
    const runQuery = vi
      .fn<DatabucketsClient["runQuery"]>()
      .mockResolvedValueOnce({ ...NO_TABLE, stepRows: stepRowsWithEmpty(23) })
      .mockResolvedValueOnce(good);
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(SAVED_QUERY));

    const rows = await source.load("slicemaster", { from: 20261214, to: 20261217 });

    expect(rows.length).toBe(8);
    expect(runQuery).toHaveBeenCalledTimes(2);
    const retried = runQuery.mock.calls[1]![0] as unknown as { steps: { select_items: { alias?: string }[] }[] };
    expect(retried.steps[25]!.select_items.map((i) => i.alias)).not.toContain("k5");
  });

  test("a day with installs but no cost yet is rerun reading another key step, not shown as empty", async () => {
    const day = { ...rowsInRange({ variable_values: { "Install Range": { number_values: [20261217, 20261217] } } } as unknown as DatabucketsQueryModel) };
    const runQuery = vi
      .fn<DatabucketsClient["runQuery"]>()
      .mockResolvedValueOnce({ ...NO_TABLE, stepRows: stepRowsWithEmpty(4, 5, 21, 23, 24, 25, 26) })
      .mockResolvedValueOnce({ ...day, truncated: false, totalRows: day.rows.length });
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(SAVED_QUERY));

    const rows = await source.load("slicemaster", { from: 20261217, to: 20261217 });

    expect(rows).toHaveLength(2);
    const retried = runQuery.mock.calls[1]![0] as unknown as { steps: { dataset: string; select_items: { alias?: string }[] }[] };
    expect(retried.steps[25]!.dataset).toBe("STEP 19");
    expect(retried.steps[25]!.select_items.map((i) => i.alias)).toEqual(["k1", "k2", "k4", "all_keys"]);
  });

  test("a range where no step has a key is empty after one query, however long it is", async () => {
    const runQuery = vi.fn<DatabucketsClient["runQuery"]>(async () => ({ ...NO_TABLE, stepRows: stepRowsWithEmpty(...KEY_SOURCE_STEPS, 25, 26) }));
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(SAVED_QUERY));

    expect(await source.load("slicemaster", { from: 20261214, to: 20261217 })).toEqual([]);
    expect(runQuery).toHaveBeenCalledTimes(1);
  });

  test("a day that has rows on Databuckets but still no table is an error, never an empty day", async () => {
    const runQuery = vi.fn<DatabucketsClient["runQuery"]>(async () => ({ ...NO_TABLE, stepRows: stepRowsWithEmpty(26) }));
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(SAVED_QUERY));

    await expect(source.load("slicemaster", { from: 20261217, to: 20261217 })).rejects.toThrow(/one day \(20261217\) came back with no table/);
  });

  test("a range whose key list is too long (no table) is split until each part returns rows", async () => {
    const runQuery = vi.fn<DatabucketsClient["runQuery"]>(async (query) => {
      const [from, to] = installRange(query);
      if (to - from >= 2) return { ...NO_TABLE, stepRows: stepRowsWithEmpty(26) };
      const { columns, rows } = rowsInRange(query);
      return { columns, rows, truncated: false, totalRows: rows.length };
    });
    const source = new DatabucketsSource([GAME], { runQuery }, vi.fn(SAVED_QUERY));

    const rows = await source.load("slicemaster", { from: 20261214, to: 20261217 });

    expect(rows).toHaveLength(8);
  });
});
