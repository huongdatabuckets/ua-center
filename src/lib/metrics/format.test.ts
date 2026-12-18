import { describe, expect, test } from "vitest";
import { formatMetric } from "./format";

describe("formatMetric (reference/COSTCENTER-UI.md 'Định dạng số')", () => {
  test.each([
    [1079.4, "$1,079"],
    [1000, "$1,000"],
    [2.98, "$2.98"],
    [1.3333, "$1.333"],
    [418.5041, "$418.504"],
    [0.045, "$0.045"],
    [999.9996, "$1,000"],
    [0, "$0"],
    [-12.5, "-$12.5"],
  ])("usd %s → %s", (value, expected) => {
    expect(formatMetric(value, "usd")).toBe(expected);
  });

  test.each([
    [54.321, "54.32%"],
    [100, "100%"],
    [7.1, "7.1%"],
  ])("pct %s → %s", (value, expected) => {
    expect(formatMetric(value, "pct")).toBe(expected);
  });

  test.each([
    [1085, "1,085"],
    [1084.6, "1,085"],
  ])("int %s → %s", (value, expected) => {
    expect(formatMetric(value, "int")).toBe(expected);
  });

  test("d2 keeps at most 2 decimals with thousand separators", () => {
    expect(formatMetric(12.3456, "d2")).toBe("12.35");
    expect(formatMetric(1234.5, "d2")).toBe("1,234.5");
  });

  test("null and non-finite values give an empty cell", () => {
    expect(formatMetric(null, "usd")).toBe("");
    expect(formatMetric(Number.NaN, "pct")).toBe("");
    expect(formatMetric(Number.POSITIVE_INFINITY, "int")).toBe("");
  });
});
