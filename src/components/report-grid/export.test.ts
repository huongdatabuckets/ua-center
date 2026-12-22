import { describe, expect, test } from "vitest";
import { csvSafe, dimensionText, exportFileName, exportGroupLabel, skipInExport, type ExportNode } from "./export";

function node(fields: Partial<ExportNode> & { level: number }): ExportNode {
  return { key: null, field: null, group: true, expanded: false, parent: null, rowPinned: null, footer: false, ...fields };
}

const root = node({ level: -1, expanded: true });
const applovin = node({ level: 0, key: "applovin", field: "network", expanded: true, parent: root });
const unity = node({ level: 0, key: "unity", field: "network", expanded: false, parent: root });
const alUs = node({ level: 1, key: "AL_US", field: "campaign", expanded: false, parent: applovin });
const unAll = node({ level: 1, key: "UN_ALL", field: "campaign", parent: unity });
const date = node({ level: 2, key: "20261217", field: "date", parent: alUs });
const leaf = node({ level: 3, group: false, parent: date });
const total = node({ level: -1, rowPinned: "bottom" });

describe("skipInExport", () => {
  test("keeps the groups the user can see and the Total row", () => {
    expect([applovin, unity, alUs, total].map(skipInExport)).toEqual([false, false, false, false]);
  });

  test("skips groups inside a closed group, and leaf rows", () => {
    expect(skipInExport(unAll)).toBe(true);
    expect(skipInExport(date)).toBe(true);
    expect(skipInExport(leaf)).toBe(true);
  });
});

describe("a table with no Row Groups", () => {
  const detail = node({ level: 0, group: false, parent: root });

  test("exports its leaf rows and the Total", () => {
    expect([detail, total].map(skipInExport)).toEqual([false, false]);
  });

  test("names each line by its dimensions, the Total in the first one, dates as yyyy-mm-dd", () => {
    expect(dimensionText("network", "unity", { isTotal: false, isFirst: true })).toBe("unity");
    expect(dimensionText("date", 20261217, { isTotal: false, isFirst: false })).toBe("2026-12-17");
    expect(dimensionText("network", undefined, { isTotal: true, isFirst: true })).toBe("Total");
    expect(dimensionText("date", undefined, { isTotal: true, isFirst: false })).toBe("");
  });
});

describe("exportGroupLabel", () => {
  test("writes the path from the top level, dates as yyyy-mm-dd", () => {
    expect(exportGroupLabel(applovin)).toBe("applovin");
    expect(exportGroupLabel(alUs)).toBe("applovin -> AL_US");
    expect(exportGroupLabel(date)).toBe("applovin -> AL_US -> 2026-12-17");
  });

  test("names the Total row", () => {
    expect(exportGroupLabel(total)).toBe("Total");
  });
});

test("file name is <game>_campaign_<from>_<to>.csv", () => {
  expect(exportFileName("slicemaster", 20261210, 20261217)).toBe("slicemaster_campaign_2026-12-10_2026-12-17.csv");
});

describe("csvSafe", () => {
  test.each(["=HYPERLINK(\"http://x\")", "+1", "-cmd", "@SUM(A1)", "\tx", "\rx"])("defuses %s so a sheet treats it as text", (text) => {
    expect(csvSafe(text)).toBe(`'${text}`);
  });

  test("leaves ordinary text alone", () => {
    expect(csvSafe("applovin -> AL_US")).toBe("applovin -> AL_US");
  });
});
