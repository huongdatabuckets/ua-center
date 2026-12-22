import { describe, expect, test, vi } from "vitest";
import { makeSyntheticLeaves, toCsv } from "../../../tests/fixtures/synthetic.ts";
import { CsvSnapshotSource, parseLeafCsv, parseLeafTable } from "./csv-snapshot-source";
import { DataLoadError } from "./types";

const GAME = {
  id: "slicemaster",
  name: "Slice Master",
  bundle: "com.sg.slice.master.drop.fest.jam",
  platform: "android",
  publisher: "Super Game",
  orgId: 10064,
  insightId: 81523,
  files: ["slice_a.csv", "slice_b.csv"],
};

const leaves = (network: string, seed: number) =>
  makeSyntheticLeaves({
    seed,
    lastDate: 20261217,
    days: 3,
    networks: [{ network, campaigns: ["C1"] }],
    countries: ["US", "UK"],
  });

function sourceWith(files: Record<string, string>) {
  const fetchText = vi.fn(async (path: string) => {
    const text = files[path];
    if (text === undefined) throw new DataLoadError("FILE_NOT_FOUND", `${path} not found`);
    return text;
  });
  return { source: new CsvSnapshotSource(fetchText), fetchText };
}

const FILES = {
  "games.json": JSON.stringify([GAME]),
  "slice_a.csv": toCsv(leaves("applovin", 1)),
  "slice_b.csv": toCsv(leaves("unity", 2)),
};

describe("parseLeafCsv", () => {
  test("parses every row into LeafRows", () => {
    const rows = parseLeafCsv(FILES["slice_a.csv"], "slice_a.csv");
    expect(rows).toHaveLength(6);
    expect(rows[0]!.network).toBe("applovin");
  });

  test("lists all missing columns at once, with the file name", () => {
    const csv = "network,campaign,country,date\napplovin,C1,US,20261217\n";
    expect(() => parseLeafCsv(csv, "bad.csv")).toThrow(/bad\.csv.*missing columns.*costs.*cohort_age/s);
  });

  test("reports malformed rows with their line number", () => {
    const [header, firstRow] = FILES["slice_a.csv"].split("\n");
    const csv = `${header}\n${firstRow}\napplovin,C1\n`;
    expect(() => parseLeafCsv(csv, "short.csv")).toThrow(/short\.csv.*row 3/);
  });

  test("tolerates a UTF-8 BOM and Windows line endings", () => {
    const csv = `\uFEFF${FILES["slice_a.csv"].replaceAll("\n", "\r\n")}`;
    expect(parseLeafCsv(csv, "bom.csv")).toHaveLength(6);
  });
});

describe("CsvSnapshotSource", () => {
  test("listGames reads games.json", async () => {
    const { source } = sourceWith(FILES);
    expect(await source.listGames()).toEqual([GAME]);
  });

  test("load merges every file of the game and applies date + dimension filters", async () => {
    const { source } = sourceWith(FILES);

    const all = await source.load("slicemaster", { from: 20261215, to: 20261217 });
    const filtered = await source.load("slicemaster", { from: 20261216, to: 20261217, network: ["unity"], country: ["UK"] });

    expect(all).toHaveLength(12);
    expect(filtered).toHaveLength(2);
    expect(filtered.every((r) => r.network === "unity" && r.country === "UK")).toBe(true);
  });

  test("parses each file once and reuses it for later loads", async () => {
    const { source, fetchText } = sourceWith(FILES);

    await source.load("slicemaster", { from: 20261215, to: 20261217 });
    await source.load("slicemaster", { from: 20261216, to: 20261216 });

    expect(fetchText.mock.calls.filter(([path]) => path.endsWith(".csv"))).toHaveLength(2);
  });

  test("rejects the same leaf appearing in two files", async () => {
    const { source } = sourceWith({ ...FILES, "slice_b.csv": FILES["slice_a.csv"] });
    await expect(source.load("slicemaster", { from: 20261215, to: 20261217 })).rejects.toThrow(/duplicate leaf/);
  });

  test("unknown game → GAME_NOT_FOUND", async () => {
    const { source } = sourceWith(FILES);
    await expect(source.load("nope", { from: 20261215, to: 20261217 })).rejects.toMatchObject({ code: "GAME_NOT_FOUND" });
  });

  test("invalid params → INVALID_PARAMS before any file is fetched", async () => {
    const { source, fetchText } = sourceWith(FILES);
    await expect(source.load("slicemaster", { from: 20261217, to: 20261215 })).rejects.toMatchObject({
      code: "INVALID_PARAMS",
    });
    expect(fetchText).not.toHaveBeenCalled();
  });

  test("a failed file fetch is not cached, so a retry can succeed", async () => {
    const files: Record<string, string> = { "games.json": FILES["games.json"], "slice_a.csv": FILES["slice_a.csv"] };
    const { source } = sourceWith(files);

    await expect(source.load("slicemaster", { from: 20261215, to: 20261217 })).rejects.toMatchObject({
      code: "FILE_NOT_FOUND",
    });
    files["slice_b.csv"] = FILES["slice_b.csv"];
    await expect(source.load("slicemaster", { from: 20261215, to: 20261217 })).resolves.toHaveLength(12);
  });
});

describe("parseLeafTable", () => {
  const [header = "", ...lines] = toCsv(makeSyntheticLeaves({ seed: 5, lastDate: 20261217, days: 2, networks: [{ network: "unity", campaigns: ["UN_ALL"] }], countries: ["US"] })).trim().split(/\r?\n/);
  const columns = header.split(",");
  const rows = lines.map((line) => line.split(",").map((cell) => (cell === "" || Number.isNaN(Number(cell)) ? cell : Number(cell))));

  test("reads a { columns, rows } table with numbers the same as the CSV", () => {
    expect(parseLeafTable(columns, rows, "t")).toEqual(parseLeafCsv([header, ...lines].join("\n"), "t"));
  });

  test("a table without the needed columns fails like a CSV", () => {
    expect(() => parseLeafTable(["network"], [["unity"]], "t")).toThrow(expect.objectContaining({ code: "MISSING_COLUMNS" }));
  });

  test("a row with the wrong number of values names the row", () => {
    expect(() => parseLeafTable(columns, [["unity"]], "t")).toThrow(`t row 1: 1 values for ${columns.length} columns`);
  });
});

describe("CsvSnapshotSource.invalidate", () => {
  test("Refresh reads the game list and the CSV files again", async () => {
    const { source, fetchText } = sourceWith(FILES);
    await source.load("slicemaster", { from: 20000101, to: 20991231 });
    const reads = fetchText.mock.calls.length;

    await source.load("slicemaster", { from: 20000101, to: 20991231 });
    expect(fetchText).toHaveBeenCalledTimes(reads);

    source.invalidate();
    await source.load("slicemaster", { from: 20000101, to: 20991231 });
    expect(fetchText).toHaveBeenCalledTimes(reads * 2);
  });
});
