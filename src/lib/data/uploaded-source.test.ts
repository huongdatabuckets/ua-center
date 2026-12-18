import { describe, expect, test, vi } from "vitest";
import { leaf } from "../../../tests/fixtures/leaf.ts";
import { ALL_DATES, MAX_UPLOAD_BYTES, checkUploadSize, withUploadedRows } from "./uploaded-source";
import type { DataSource, GameInfo, LeafRow } from "./types";

const GAME: GameInfo = {
  id: "slicemaster", name: "Slice Master", bundle: "com.x", platform: "android", publisher: "Super Game",
  orgId: 1, insightId: 2, files: ["a.csv"],
};
const BASE_ROWS: LeafRow[] = [leaf({ network: "base" })];

function baseSource(): DataSource {
  return { listGames: vi.fn(async () => [GAME]), load: vi.fn(async () => BASE_ROWS) };
}

describe("withUploadedRows", () => {
  test("serves uploaded rows for that game instead of the base source, with params applied", async () => {
    const base = baseSource();
    const uploaded = [leaf({ date: 20261210, network: "up" }), leaf({ date: 20261217, network: "up" })];

    const source = withUploadedRows(base, "slicemaster", uploaded);
    const rows = await source.load("slicemaster", { from: 20261215, to: 20261217 });

    expect(rows).toEqual([uploaded[1]]);
    expect(base.load).not.toHaveBeenCalled();
  });

  test("other games still come from the base source", async () => {
    const base = baseSource();
    const source = withUploadedRows(base, "other", [leaf()]);

    await expect(source.load("slicemaster", ALL_DATES)).resolves.toBe(BASE_ROWS);
  });

  test("a second upload for the same game replaces the first and leaves the earlier source untouched", async () => {
    const base = baseSource();
    const first = withUploadedRows(base, "slicemaster", [leaf({ network: "first" })]);
    const second = withUploadedRows(first, "slicemaster", [leaf({ network: "second" })]);

    expect((await second.load("slicemaster", ALL_DATES))[0]?.network).toBe("second");
    expect((await first.load("slicemaster", ALL_DATES))[0]?.network).toBe("first");
  });

  test("rejects uploads with duplicate leaves and unknown games", async () => {
    expect(() => withUploadedRows(baseSource(), "slicemaster", [leaf(), leaf()])).toThrow(/duplicate leaf/);
    const source = withUploadedRows(baseSource(), "nope", [leaf()]);
    await expect(source.load("nope", ALL_DATES)).rejects.toMatchObject({ code: "GAME_NOT_FOUND" });
  });

  test("validates params before serving uploaded rows", async () => {
    const source = withUploadedRows(baseSource(), "slicemaster", [leaf()]);
    await expect(source.load("slicemaster", { from: 20261217, to: 20261201 })).rejects.toMatchObject({ code: "INVALID_PARAMS" });
  });

  test("listGames comes from the base source", async () => {
    await expect(withUploadedRows(baseSource(), "slicemaster", [leaf()]).listGames()).resolves.toEqual([GAME]);
  });
});

describe("checkUploadSize", () => {
  test("accepts a file up to the limit and refuses a bigger one with a clear message", () => {
    expect(() => checkUploadSize(MAX_UPLOAD_BYTES, "ok.csv")).not.toThrow();
    expect(() => checkUploadSize(MAX_UPLOAD_BYTES + 1, "big.csv")).toThrow(/big\.csv is larger than 50 MB/);
  });
});
