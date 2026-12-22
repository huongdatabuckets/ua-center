import { describe, expect, test } from "vitest";
import {
  DEFAULT_VIEW,
  decodeBase64Json,
  decodeReportState,
  encodeBase64Json,
  encodeReportState,
  queryIssues,
  type ReportQuery,
  type ReportView,
} from "./codec";
import { VIEW_GROUPS } from "@/config/views";

const QUERY: ReportQuery = {
  templateId: "super",
  from: 20261211,
  to: 20261218,
  storeFeePct: 15,
  dimensionFilters: [
    { dimension: "network", op: "equals", values: ["applovin", "mintegral"] },
    { dimension: "campaign", op: "notEqual", values: ["Thử nghiệm · VN 🚀"] },
  ],
  metricFilters: [{ metricId: "spend", min: 100, max: null }],
};

const withParam = (name: string, value: string) => {
  const params = encodeReportState(QUERY, DEFAULT_VIEW);
  params.set(name, value);
  return params;
};

describe("base64 JSON", () => {
  test("round-trips unicode", () => {
    const value = { name: "Thử nghiệm 🚀", n: [1, 2] };
    expect(decodeBase64Json(encodeBase64Json(value))).toEqual(value);
  });

  test("uses URL-safe characters only", () => {
    expect(encodeBase64Json({ s: "??>>~~" })).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  test("also reads standard base64 with padding", () => {
    expect(decodeBase64Json(btoa(JSON.stringify({ a: "??>" })))).toEqual({ a: "??>" });
  });

  test("throws on text that is not base64 JSON", () => {
    expect(() => decodeBase64Json("%%%")).toThrow();
    expect(() => decodeBase64Json(encodeBase64Json("x").slice(0, 2))).toThrow();
  });
});

describe("encodeReportState / decodeReportState", () => {
  test("round-trips a full report state", () => {
    const view: ReportView = {
      status: "running",
      groups: VIEW_GROUPS.country,
      columns: ["installs", "spend"],
      sort: [{ colId: "installs", dir: "asc" }, { colId: "group", dir: "desc" }],
    };

    const decoded = decodeReportState(encodeReportState(QUERY, view));

    expect(decoded).toEqual({ query: QUERY, view, issues: [] });
  });

  test("writes only what differs from the defaults", () => {
    const query: ReportQuery = { ...QUERY, storeFeePct: 0, dimensionFilters: [], metricFilters: [] };

    const params = encodeReportState(query, DEFAULT_VIEW);

    expect([...params.keys()]).toEqual(["dateRange"]);
    expect(decodeReportState(params).query).toEqual(query);
  });

  test("keeps unrelated params such as the tab and replaces old report params", () => {
    const base = new URLSearchParams({ tab: "campaign-intel", view: "country", storeFee: "5" });

    const params = encodeReportState({ ...QUERY, storeFeePct: 0 }, DEFAULT_VIEW, base);

    expect(params.get("tab")).toBe("campaign-intel");
    expect(params.has("view")).toBe(false);
    expect(params.has("storeFee")).toBe(false);
    expect(base.get("view")).toBe("country");
  });

  test("no dateRange means no report has run yet", () => {
    expect(decodeReportState(new URLSearchParams("tab=campaign-intel"))).toEqual({ query: null, view: DEFAULT_VIEW, issues: [] });
  });

  test("encodes the view without a query", () => {
    const params = encodeReportState(null, { ...DEFAULT_VIEW, status: "unknown" });
    expect(params.toString()).toBe("campaign=unknown");
  });

  test.each([
    ["not base64", "%%%"],
    ["wrong shape", encodeBase64Json({ from: "2026-12-11" })],
    ["bad date", encodeBase64Json({ from: "2026-13-11", to: "2026-12-18" })],
    ["from after to", encodeBase64Json({ from: "2026-12-18", to: "2026-12-11" })],
    ["range of a year or more", encodeBase64Json({ from: "2025-12-01", to: "2026-12-18" })],
  ])("a dateRange that is %s drops the query and says why", (_case, value) => {
    const decoded = decodeReportState(withParam("dateRange", value));

    expect(decoded.query).toBeNull();
    expect(decoded.issues).toEqual([expect.stringMatching(/^dateRange: /)]);
  });

  test.each([
    ["not base64", "%%%"],
    ["not a list", encodeBase64Json({ dimension: "network" })],
    ["unknown dimension", encodeBase64Json([{ dimension: "adgroup", op: "equals", values: ["a"] }])],
    ["unknown op", encodeBase64Json([{ dimension: "network", op: "contains", values: ["a"] }])],
    ["values not strings", encodeBase64Json([{ dimension: "network", op: "equals", values: [1] }])],
    ["too many values", encodeBase64Json([{ dimension: "network", op: "equals", values: Array.from({ length: 201 }, (_, i) => `v${i}`) }])],
    ["a value too long", encodeBase64Json([{ dimension: "network", op: "equals", values: ["x".repeat(257)] }])],
  ])("dimensionsFilters that is %s is ignored with an issue", (_case, value) => {
    const decoded = decodeReportState(withParam("dimensionsFilters", value));

    expect(decoded.query?.dimensionFilters).toEqual([]);
    expect(decoded.issues).toEqual([expect.stringMatching(/^dimensionsFilters: /)]);
  });

  test.each([
    ["unknown metric", [{ metricId: "nope", min: 1, max: null }]],
    ["metric without data", [{ metricId: "bid", min: 1, max: null }]],
    ["min not a number", [{ metricId: "spend", min: "1", max: null }]],
    ["max infinite", '[{"metricId":"spend","min":null,"max":1e400}]'],
  ])("metricsFilters with %s is ignored with an issue", (_case, value) => {
    // JSON.stringify turns Infinity into null, so the infinite case is written as raw JSON text.
    const encoded = typeof value === "string" ? btoa(value) : encodeBase64Json(value);
    const decoded = decodeReportState(withParam("metricsFilters", encoded));

    expect(decoded.query?.metricFilters).toEqual([]);
    expect(decoded.issues).toEqual([expect.stringMatching(/^metricsFilters: /)]);
  });

  test.each([
    ["storeFee", "150"],
    ["storeFee", "abc"],
    ["template", "mine"],
    ["campaign", "paused"],
    ["view", "skan"],
    ["groupBy", "network,adgroup"],
    ["groupBy", "network,network"],
    ["columns", "spend,bid"],
    ["sort", "spend:up"],
    ["sort", "nope:asc"],
  ])("%s=%s falls back to the default with an issue", (name, value) => {
    const decoded = decodeReportState(withParam(name, value));

    expect(decoded.query).not.toBeNull();
    expect(decoded.issues).toEqual([expect.stringMatching(new RegExp(`^${name}: `))]);
    expect(decoded.query?.storeFeePct).toBe(name === "storeFee" ? 0 : QUERY.storeFeePct);
    expect(decoded.query?.templateId).toBe("super");
    expect(decoded.view).toEqual(DEFAULT_VIEW);
  });

  test("a preset grouping is written as view, any other grouping as groupBy", () => {
    const country = encodeReportState(null, { ...DEFAULT_VIEW, groups: VIEW_GROUPS.country });
    const custom = encodeReportState(null, { ...DEFAULT_VIEW, groups: ["date", "network"] });
    const none = encodeReportState(null, { ...DEFAULT_VIEW, groups: [] });

    expect(country.toString()).toBe("view=country");
    expect(custom.toString()).toBe("groupBy=date%2Cnetwork");
    expect(decodeReportState(custom).view.groups).toEqual(["date", "network"]);
    expect(decodeReportState(none).view.groups).toEqual([]);
  });

  test("groupBy wins over view when a link has both", () => {
    const params = new URLSearchParams({ view: "country", groupBy: "date" });
    expect(decodeReportState(params).view.groups).toEqual(["date"]);
  });

  test("an empty sort and an empty column list survive the round trip", () => {
    const view: ReportView = { ...DEFAULT_VIEW, columns: [], sort: [] };
    expect(decodeReportState(encodeReportState(null, view)).view).toEqual(view);
  });
});

describe("hostile links", () => {
  test("refuses an oversized base64 value before decoding it", () => {
    expect(() => decodeBase64Json("A".repeat(9_000))).toThrow(/too long/);
  });

  test("refuses a sort that names the same column twice", () => {
    const { view, issues } = decodeReportState(new URLSearchParams({ sort: "spend:asc,spend:desc" }));
    expect(view.sort).toEqual(DEFAULT_VIEW.sort);
    expect(issues[0]).toMatch(/^sort:/);
  });
});

describe("queryIssues", () => {
  const query = (dimensionFilters: ReportQuery["dimensionFilters"]): ReportQuery => ({
    templateId: "super",
    from: 20261210,
    to: 20261217,
    storeFeePct: 0,
    dimensionFilters,
    metricFilters: [],
  });
  const campaigns = (values: string[]) => query([{ dimension: "campaign", op: "equals", values }]);

  test("a query the link carries whole has no issue", () => {
    expect(queryIssues(campaigns(["x".repeat(256)]))).toEqual([]);
    expect(queryIssues(query([]))).toEqual([]);
  });

  test("a filter value over 256 characters is refused by name instead of dropped", () => {
    expect(queryIssues(campaigns(["x".repeat(257)]))).toEqual(["Filters: values must be at most 256 characters"]);
  });

  test("more than 200 values in one line is refused", () => {
    expect(queryIssues(campaigns(Array.from({ length: 201 }, (_, i) => `c${i}`)))).toEqual(["Filters: at most 200 values"]);
  });

  test("values that together are too long for the link are refused", () => {
    const names = Array.from({ length: 120 }, (_, i) => `campaign_${String(i).padStart(3, "0")}_${"n".repeat(40)}`);

    expect(queryIssues(campaigns(names))).toEqual(["Filters: too many or too long values to fit in the link"]);
  });

  test("what is refused is exactly what decoding would have dropped", () => {
    const asked = campaigns(["x".repeat(257)]);
    const readBack = decodeReportState(encodeReportState(asked, DEFAULT_VIEW)).query;

    expect(readBack?.dimensionFilters).toEqual([]);
    expect(queryIssues(asked)).not.toEqual([]);
  });
});
