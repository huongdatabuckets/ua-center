import { describe, expect, test, vi } from "vitest";
import { leaf } from "../../../tests/fixtures/leaf.ts";
import { ApiSource, WINDOW_TTL_MS, type FetchJson } from "@/lib/data/api-source";
import type { LeafRow } from "@/lib/data/types";
import { selectReportRows } from "@/lib/metrics/report-rows";
import type { ReportQuery } from "@/lib/url-state/codec";
import { loadReportData } from "./report-data";

const TODAY = 20261218;
const QUERY: ReportQuery = { templateId: "super", from: 20261215, to: TODAY, storeFeePct: 0, dimensionFilters: [], metricFilters: [] };

function setup() {
  const state = { now: 0, today: TODAY, rows: [] as readonly LeafRow[] };
  const fetchJson = vi.fn<FetchJson>(async () => ({ status: 200, body: { success: true, data: state.rows, error: null } }));
  const source = new ApiSource({ listGames: async () => [], fetchJson, today: () => state.today, now: () => state.now });
  return { state, fetchJson, source };
}

const running = (data: Awaited<ReturnType<typeof loadReportData>>, query: ReportQuery) =>
  selectReportRows({
    rangeRows: data.rows,
    allRows: data.game.rows,
    lastDataDate: data.game.extent!.last,
    storeFeePct: query.storeFeePct,
    dimensionFilters: [],
    metricFilters: [],
    status: "running",
    topLevel: "campaign",
  }).rows.map((row) => row.campaign);

describe("loadReportData", () => {
  test("after the browser's data expires, the report and the campaign status come from the same new copy", async () => {
    const { state, fetchJson, source } = setup();
    // First: U only spent two days ago, A spent on the last day.
    state.rows = [leaf({ campaign: "U", network: "unity", date: 20261216, costs: 60 }), leaf({ campaign: "A", date: TODAY, costs: 100 })];
    expect(running(await loadReportData(source, "slicemaster", QUERY), QUERY)).toEqual(["A"]);

    // Eleven minutes later the server has new numbers: only U, spending on the last day.
    state.now = WINDOW_TTL_MS + 60_000;
    state.rows = [leaf({ campaign: "U", network: "unity", date: TODAY, costs: 777 })];
    const next = { ...QUERY, storeFeePct: 50 };
    const data = await loadReportData(source, "slicemaster", next);

    expect(fetchJson).toHaveBeenCalledTimes(2);
    expect(data.rows.map((row) => row.costs)).toEqual([777]);
    expect(data.game.rows).toEqual(data.rows);
    expect(running(data, next)).toEqual(["U"]);
  });

  test("past midnight UTC both halves move to the new day's data", async () => {
    const { state, fetchJson, source } = setup();
    state.rows = [leaf({ campaign: "A", date: TODAY, costs: 100 })];
    await loadReportData(source, "slicemaster", QUERY);

    state.today = TODAY + 1;
    state.rows = [leaf({ campaign: "A", date: TODAY, costs: 100 }), leaf({ campaign: "U", network: "unity", date: TODAY + 1, costs: 5 })];
    const next = { ...QUERY, to: TODAY + 1 };
    const data = await loadReportData(source, "slicemaster", next);

    expect(fetchJson).toHaveBeenCalledTimes(2);
    expect(data.game.extent?.last).toBe(TODAY + 1);
    expect(running(data, next)).toEqual(["U"]);
  });

  test("a range before the loaded window is asked for on its own, next to the game data", async () => {
    const { state, fetchJson, source } = setup();
    state.rows = [leaf({ campaign: "A", date: TODAY, costs: 100 })];

    const data = await loadReportData(source, "slicemaster", { ...QUERY, from: 20260901, to: 20260905 });

    expect(fetchJson).toHaveBeenCalledTimes(2);
    expect(data.game.extent?.last).toBe(TODAY);
  });

  test("fails as a whole when either half cannot be loaded", async () => {
    const fetchJson = vi.fn<FetchJson>(async () => ({ status: 502, body: { success: false, data: null, error: "Databuckets did not answer" } }));
    const source = new ApiSource({ listGames: async () => [], fetchJson, today: () => TODAY });

    await expect(loadReportData(source, "slicemaster", QUERY)).rejects.toThrow("Databuckets did not answer");
  });
});
