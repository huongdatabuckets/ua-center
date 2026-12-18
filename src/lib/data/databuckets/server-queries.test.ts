import { beforeEach, describe, expect, test, vi } from "vitest";
import { INSIGHT_81523_LIKE } from "../../../../tests/fixtures/databuckets-insight.ts";
import type { GameInfo } from "../types";

const readFile = vi.hoisted(() => vi.fn<(path: string, encoding: string) => Promise<string>>());
vi.mock("node:fs/promises", () => ({ readFile }));

const { readServerQuery } = await import("./server-queries");

const GAME: GameInfo = { id: "slicemaster", name: "Slice Master", bundle: "b", platform: "android", publisher: "p", orgId: 10064, insightId: 81523, files: [] };

describe("readServerQuery", () => {
  beforeEach(() => {
    readFile.mockReset();
  });

  test("reads queries/<gameId>.json and returns its query", async () => {
    readFile.mockResolvedValue(JSON.stringify({ insight_id: 81523, query: INSIGHT_81523_LIKE.query }));

    expect(await readServerQuery(GAME)).toEqual(INSIGHT_81523_LIKE.query);
    expect(readFile.mock.calls[0]![0]).toMatch(/queries[\\/]slicemaster\.json$/);
  });

  test("a missing file says which insight to copy", async () => {
    readFile.mockRejectedValue(new Error("ENOENT"));
    await expect(readServerQuery(GAME)).rejects.toThrow("queries/slicemaster.json is missing: copy the QueryModel of insight 81523");
  });

  test("refuses broken JSON, another insight, and an unsafe game id without reading", async () => {
    readFile.mockResolvedValue("{");
    await expect(readServerQuery(GAME)).rejects.toThrow("is not valid JSON");

    readFile.mockResolvedValue(JSON.stringify({ insight_id: 1, query: INSIGHT_81523_LIKE.query }));
    await expect(readServerQuery(GAME)).rejects.toThrow("insight 1, not 81523");

    readFile.mockClear();
    await expect(readServerQuery({ ...GAME, id: "../secrets" })).rejects.toMatchObject({ code: "GAME_NOT_FOUND" });
    expect(readFile).not.toHaveBeenCalled();
  });
});

test("the saved Slice Master query has every variable the app binds", async () => {
  const actual = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  readFile.mockImplementation((path, encoding) => actual.readFile(path, encoding as BufferEncoding));
  const query = await readServerQuery(GAME);
  expect(Object.keys(query.variable_values ?? {}).sort()).toEqual(
    ["Campaign", "Cohort Time", "Country", "Install Range", "Install Time", "Network", "Store fee %"],
  );
});
