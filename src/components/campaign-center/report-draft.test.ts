import { describe, expect, test } from "vitest";
import type { ReportQuery } from "@/lib/url-state/codec";
import {
  EMPTY_DIMENSION_LINE,
  EMPTY_METRIC_LINE,
  draftFromQuery,
  insertAfter,
  queryFromDraft,
  removeAt,
  replaceAt,
  type ReportDraft,
} from "./report-draft";

const QUERY: ReportQuery = {
  templateId: "super",
  from: 20261211,
  to: 20261218,
  storeFeePct: 15,
  dimensionFilters: [{ dimension: "network", op: "notEqual", values: ["unity"] }],
  metricFilters: [{ metricId: "spend", min: 10, max: null }],
};

describe("draftFromQuery", () => {
  test("starts from the last run query", () => {
    expect(draftFromQuery(QUERY, null)).toEqual({
      templateId: "super",
      from: 20261211,
      to: 20261218,
      storeFeePct: 15,
      dimensionLines: QUERY.dimensionFilters,
      metricLines: QUERY.metricFilters,
    });
  });

  test("without a query: default range, fee 0 and one empty line of each kind", () => {
    expect(draftFromQuery(null, { from: 20261211, to: 20261218 })).toEqual({
      templateId: "super",
      from: 20261211,
      to: 20261218,
      storeFeePct: 0,
      dimensionLines: [EMPTY_DIMENSION_LINE],
      metricLines: [EMPTY_METRIC_LINE],
    });
  });

  test("without a query or data the range stays empty", () => {
    expect(draftFromQuery(null, null)).toMatchObject({ from: null, to: null });
  });
});

describe("queryFromDraft", () => {
  const draft: ReportDraft = {
    templateId: "super",
    from: 20261211,
    to: 20261218,
    storeFeePct: 2.5,
    dimensionLines: [
      { dimension: "country", op: "equals", values: ["US"] },
      { dimension: "network", op: "equals", values: [] },
      { dimension: null, op: "equals", values: ["x"] },
    ],
    metricLines: [
      { metricId: "spend", min: null, max: 5 },
      { metricId: "installs", min: null, max: null },
      { metricId: null, min: 1, max: 2 },
    ],
  };

  test("keeps only complete filter lines", () => {
    expect(queryFromDraft(draft)).toEqual({
      templateId: "super",
      from: 20261211,
      to: 20261218,
      storeFeePct: 2.5,
      dimensionFilters: [{ dimension: "country", op: "equals", values: ["US"] }],
      metricFilters: [{ metricId: "spend", min: null, max: 5 }],
    });
  });

  test("is null until a date range is picked", () => {
    expect(queryFromDraft({ ...draft, from: null, to: null })).toBeNull();
  });

  test("round-trips through draftFromQuery", () => {
    expect(queryFromDraft(draftFromQuery(QUERY, null))).toEqual(QUERY);
  });
});

describe("line list helpers", () => {
  const lines = ["a", "b", "c"] as const;

  test("replaceAt and insertAfter return new lists", () => {
    expect(replaceAt(lines, 1, "x")).toEqual(["a", "x", "c"]);
    expect(insertAfter(lines, 0, "x")).toEqual(["a", "x", "b", "c"]);
    expect(lines).toEqual(["a", "b", "c"]);
  });

  test("removeAt keeps one empty line when the last line goes", () => {
    expect(removeAt(lines, 2, "empty")).toEqual(["a", "b"]);
    expect(removeAt(["a"], 0, "empty")).toEqual(["empty"]);
  });
});
