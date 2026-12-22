import { describe, expect, test } from "vitest";
import { parseGamesJson } from "./games-schema.mjs";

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
