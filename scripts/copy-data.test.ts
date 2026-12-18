import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { copyGameData, parseGamesJson } from "./copy-data.mjs";

const VALID_GAME = {
  id: "slicemaster",
  name: "Slice Master",
  bundle: "com.sg.slice.master.drop.fest.jam",
  platform: "android",
  publisher: "Super Game",
  orgId: 10064,
  insightId: 81523,
  files: ["slicemaster_20261129_20261217.csv"],
};

describe("parseGamesJson", () => {
  test("accepts a valid games list", () => {
    // Arrange
    const raw = JSON.stringify([VALID_GAME]);

    // Act
    const games = parseGamesJson(raw);

    // Assert
    expect(games).toEqual([VALID_GAME]);
  });

  test("throws a clear error when JSON is malformed", () => {
    expect(() => parseGamesJson("{not json")).toThrow(/games\.json is not valid JSON/);
  });

  test("throws when the root is not an array", () => {
    expect(() => parseGamesJson(JSON.stringify(VALID_GAME))).toThrow(/must be an array/);
  });

  test("names the game and the field when a required field is missing", () => {
    const noFiles = Object.fromEntries(Object.entries(VALID_GAME).filter(([key]) => key !== "files"));
    expect(() => parseGamesJson(JSON.stringify([noFiles]))).toThrow(/slicemaster.*files/);
  });

  test("rejects file names that try to escape the data folder", () => {
    const bad = { ...VALID_GAME, files: ["../secrets.csv"] };
    expect(() => parseGamesJson(JSON.stringify([bad]))).toThrow(/invalid file name/);
  });

  test.each([
    ["an entry that is not an object", [42], /games\.json\[0\] must be an object/],
    ["a non-integer orgId", [{ ...VALID_GAME, orgId: "10064" }], /slicemaster.*orgId must be an integer/],
    ["an empty name", [{ ...VALID_GAME, name: "  " }], /slicemaster.*name must be a non-empty string/],
    ["files that is not an array", [{ ...VALID_GAME, files: "a.csv" }], /slicemaster.*files must be an array/],
    ["a file entry that is not a string", [{ ...VALID_GAME, files: [7] }], /slicemaster.*files\[0\] must be a non-empty string/],
  ])("rejects %s", (_label, games, message) => {
    expect(() => parseGamesJson(JSON.stringify(games))).toThrow(message);
  });

  test("rejects duplicate game ids", () => {
    expect(() => parseGamesJson(JSON.stringify([VALID_GAME, VALID_GAME]))).toThrow(/duplicate game id/);
  });
});

describe("copyGameData", () => {
  let root: string;
  let dataDir: string;
  let outDir: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "copy-data-"));
    dataDir = join(root, "data");
    outDir = join(root, "public", "data");
    await mkdir(dataDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  test("copies declared CSV files and games.json into the output folder", async () => {
    // Arrange
    await writeFile(join(dataDir, "games.json"), JSON.stringify([VALID_GAME]));
    await writeFile(join(dataDir, VALID_GAME.files[0]!), "network,date\napplovin,20261129\n");

    // Act
    const result = await copyGameData({ dataDir, outDir });

    // Assert
    expect(result.copied).toEqual([VALID_GAME.files[0]]);
    expect(result.missing).toEqual([]);
    expect(await readFile(join(outDir, VALID_GAME.files[0]!), "utf8")).toContain("applovin");
    expect(JSON.parse(await readFile(join(outDir, "games.json"), "utf8"))).toEqual([VALID_GAME]);
  });

  test("reports missing CSV files without failing", async () => {
    await writeFile(join(dataDir, "games.json"), JSON.stringify([VALID_GAME]));

    const result = await copyGameData({ dataDir, outDir });

    expect(result.copied).toEqual([]);
    expect(result.missing).toEqual([{ gameId: "slicemaster", file: VALID_GAME.files[0] }]);
    expect(existsSync(join(outDir, "games.json"))).toBe(true);
  });

  test("removes stale CSV files from a previous copy", async () => {
    await writeFile(join(dataDir, "games.json"), JSON.stringify([VALID_GAME]));
    await mkdir(outDir, { recursive: true });
    await writeFile(join(outDir, "old_20250101_20250102.csv"), "stale");

    await copyGameData({ dataDir, outDir });

    expect(existsSync(join(outDir, "old_20250101_20250102.csv"))).toBe(false);
  });

  test("throws when games.json is missing", async () => {
    await expect(copyGameData({ dataDir, outDir })).rejects.toThrow(/games\.json not found/);
  });
});
