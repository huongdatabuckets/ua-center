import Papa from "papaparse";
import { describe, expect, test, vi } from "vitest";
import { INSIGHT_81523_LIKE } from "../../../../tests/fixtures/databuckets-insight.ts";
import { makeSyntheticLeaves, toCsv } from "../../../../tests/fixtures/synthetic.ts";
import type { GameInfo } from "../types";
import type { DatabucketsQueryModel } from "./bind-variables";
import type { DatabucketsClient } from "./client";
import { DatabucketsSource, extractQueryModel } from "./databuckets-source";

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
  return { columns, rows };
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
