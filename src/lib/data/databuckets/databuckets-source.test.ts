import { describe, expect, test, vi } from "vitest";
import { INSIGHT_81523_LIKE } from "../../../../tests/fixtures/databuckets-insight.ts";
import type { GameInfo } from "../types";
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

function fakeClient(overrides: Partial<DatabucketsClient> = {}): DatabucketsClient {
  return {
    getInsight: vi.fn(async () => INSIGHT_81523_LIKE),
    getQueryResult: vi.fn(async () => null),
    runInsight: vi.fn(async () => ({ some: "result" })),
    runInsightCsv: vi.fn(async () => ({ url: "https://files.example.test/x.csv" })),
    ...overrides,
  };
}

describe("extractQueryModel", () => {
  test("returns the insight's query", () => {
    expect(extractQueryModel(INSIGHT_81523_LIKE)).toBe(INSIGHT_81523_LIKE.query);
  });

  test.each([[null], [{}], [{ query: "x" }], [{ query: { steps: [] } }]])("rejects %j as UNSUPPORTED", (insight) => {
    expect(() => extractQueryModel(insight)).toThrow(expect.objectContaining({ code: "UNSUPPORTED" }));
  });
});

describe("DatabucketsSource", () => {
  test("listGames returns the configured games", async () => {
    expect(await new DatabucketsSource([GAME], fakeClient()).listGames()).toEqual([GAME]);
  });

  test("binds the request to the insight query, tries the cache, then runs without saving", async () => {
    const client = fakeClient();
    const source = new DatabucketsSource([GAME], client);

    await source.load("slicemaster", { from: 20261129, to: 20261217, network: ["unity"] }).catch(() => undefined);

    expect(client.getInsight).toHaveBeenCalledWith(81523);
    const [orgId, query] = vi.mocked(client.getQueryResult).mock.calls[0]!;
    expect(orgId).toBe(10064);
    expect((query.variable_values as Record<string, { string_values: string[] }>).Network!.string_values).toEqual(["unity"]);
    expect(client.runInsight).toHaveBeenCalledWith(10064, query);
  });

  test("uses the cached result and skips running when one exists", async () => {
    const client = fakeClient({ getQueryResult: vi.fn(async () => ({ cached: true })) });

    await new DatabucketsSource([GAME], client).load("slicemaster", { from: 20261129, to: 20261217 }).catch(() => undefined);

    expect(client.runInsight).not.toHaveBeenCalled();
  });

  test("stops with UNSUPPORTED until the result format is known (Phase 2)", async () => {
    const source = new DatabucketsSource([GAME], fakeClient());
    await expect(source.load("slicemaster", { from: 20261129, to: 20261217 })).rejects.toMatchObject({ code: "UNSUPPORTED" });
  });

  test("validates params and game before calling Databuckets", async () => {
    const client = fakeClient();
    const source = new DatabucketsSource([GAME], client);

    await expect(source.load("slicemaster", { from: 20261217, to: 20261129 })).rejects.toMatchObject({ code: "INVALID_PARAMS" });
    await expect(source.load("other", { from: 20261129, to: 20261217 })).rejects.toMatchObject({ code: "GAME_NOT_FOUND" });
    expect(client.getInsight).not.toHaveBeenCalled();
  });
});
