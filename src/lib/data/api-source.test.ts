import { describe, expect, test, vi } from "vitest";
import { leaf } from "../../../tests/fixtures/leaf.ts";
import { ApiSource, WINDOW_DAYS, WINDOW_TTL_MS, reportUrl, type FetchJson } from "./api-source";
import { ALL_DATES } from "./uploaded-source";
import type { LeafRow } from "./types";

const TODAY = 20261218;
const WINDOW_FROM = 20261118; // TODAY - 30 days
const ROWS: readonly LeafRow[] = [
  leaf({ date: 20261120, network: "unity" }),
  leaf({ date: 20261217, network: "applovin" }),
  leaf({ date: 20261218, network: "unity" }),
];

function setup(reply: { status: number; body: unknown } = { status: 200, body: { success: true, data: ROWS, error: null } }) {
  const fetchJson = vi.fn<FetchJson>(async () => reply);
  const source = new ApiSource({ listGames: async () => [], fetchJson, today: () => TODAY });
  return { fetchJson, source };
}

const requested = (fetchJson: ReturnType<typeof setup>["fetchJson"], call = 0) =>
  new URL(fetchJson.mock.calls[call]![0], "http://x").searchParams;

describe("reportUrl", () => {
  test("puts the game, range and every filter value in the query string", () => {
    expect(reportUrl("slicemaster", { from: 20261210, to: 20261217, country: ["US", "VN"] })).toBe(
      "/api/report?game=slicemaster&from=20261210&to=20261217&country=US&country=VN",
    );
  });
});

describe("ApiSource", () => {
  test("loads the whole game as the last WINDOW_DAYS days, once", async () => {
    const { fetchJson, source } = setup();

    expect(await source.load("slicemaster", ALL_DATES)).toEqual(ROWS);
    await source.load("slicemaster", ALL_DATES);

    expect(fetchJson).toHaveBeenCalledTimes(1);
    expect([requested(fetchJson).get("from"), requested(fetchJson).get("to")]).toEqual([String(WINDOW_FROM), String(TODAY)]);
    expect(WINDOW_DAYS).toBe(31);
  });

  test("cuts ranges and filters inside the window from the loaded rows, without another request", async () => {
    const { fetchJson, source } = setup();
    await source.load("slicemaster", ALL_DATES);

    const rows = await source.load("slicemaster", { from: 20261210, to: 20261218, network: ["unity"] });

    expect(rows).toEqual([ROWS[2]]);
    expect(fetchJson).toHaveBeenCalledTimes(1);
  });

  test("asks the API directly for a range that starts before the window", async () => {
    const { fetchJson, source } = setup();

    await source.load("slicemaster", { from: 20261101, to: 20261125, country: ["US"] });

    expect(requested(fetchJson).toString()).toBe("game=slicemaster&from=20261101&to=20261125&country=US");
  });

  test.each([
    [429, "RATE_LIMITED", "Databuckets is busy, try again in 30 s"],
    [501, "UNSUPPORTED", "Databuckets MCP is not configured on this server"],
    [502, "UPSTREAM", "Databuckets MCP failed with HTTP 500"],
  ] as const)("HTTP %i becomes %s with the server's message", async (status, code, error) => {
    const { source } = setup({ status, body: { success: false, data: null, error } });
    await expect(source.load("slicemaster", ALL_DATES)).rejects.toMatchObject({ code, message: error });
  });

  test("Refresh (invalidate) asks the server again and shows what it now says", async () => {
    const reply = (rows: readonly LeafRow[]) => ({ status: 200, body: { success: true, data: rows, error: null } });
    const fetchJson = vi.fn<FetchJson>().mockResolvedValueOnce(reply(ROWS)).mockResolvedValueOnce(reply([ROWS[0]!]));
    const source = new ApiSource({ listGames: async () => [], fetchJson, today: () => TODAY });

    expect(await source.load("slicemaster", ALL_DATES)).toHaveLength(3);
    source.invalidate();

    expect(await source.load("slicemaster", ALL_DATES)).toEqual([ROWS[0]]);
    expect(fetchJson).toHaveBeenCalledTimes(2);
  });

  test("a loaded window is reused for ten minutes, then loaded again; a new UTC day loads its own window", async () => {
    const clock = { now: 0, today: TODAY };
    const fetchJson = vi.fn<FetchJson>(async () => ({ status: 200, body: { success: true, data: ROWS, error: null } }));
    const source = new ApiSource({ listGames: async () => [], fetchJson, today: () => clock.today, now: () => clock.now });

    await source.load("slicemaster", ALL_DATES);
    clock.now = WINDOW_TTL_MS - 1;
    await source.load("slicemaster", ALL_DATES);
    expect(fetchJson).toHaveBeenCalledTimes(1);

    clock.now = WINDOW_TTL_MS;
    await source.load("slicemaster", ALL_DATES);
    expect(fetchJson).toHaveBeenCalledTimes(2);

    clock.today = TODAY + 1;
    await source.load("slicemaster", ALL_DATES);
    expect(fetchJson).toHaveBeenCalledTimes(3);
    expect(requested(fetchJson, 2).get("to")).toBe(String(TODAY + 1));
  });

  test("loads in flight at the same time share one request", async () => {
    const { fetchJson, source } = setup();

    await Promise.all([source.load("slicemaster", ALL_DATES), source.load("slicemaster", { from: 20261210, to: 20261218 })]);

    expect(fetchJson).toHaveBeenCalledTimes(1);
  });

  test("a failed window load is retried on the next request", async () => {
    const fetchJson = vi
      .fn<FetchJson>()
      .mockResolvedValueOnce({ status: 502, body: "not json" })
      .mockResolvedValueOnce({ status: 200, body: { success: true, data: ROWS, error: null } });
    const source = new ApiSource({ listGames: async () => [], fetchJson, today: () => TODAY });

    await expect(source.load("g", ALL_DATES)).rejects.toThrow("the report request failed (HTTP 502)");
    await expect(source.load("g", ALL_DATES)).resolves.toEqual(ROWS);
  });

  test("a network failure reads as the report server being unreachable", async () => {
    const source = new ApiSource({ listGames: async () => [], fetchJson: async () => Promise.reject(new TypeError("x")), today: () => TODAY });
    await expect(source.load("g", ALL_DATES)).rejects.toThrow("the report server could not be reached");
  });
});
