import { describe, expect, test } from "vitest";
import { INSIGHT_81523_LIKE } from "../../../../tests/fixtures/databuckets-insight.ts";
import { bindVariables, type DatabucketsQueryModel } from "./bind-variables";

const QUERY = INSIGHT_81523_LIKE.query as DatabucketsQueryModel;
const values = (query: DatabucketsQueryModel) => query.variable_values!;

describe("bindVariables", () => {
  test("sets Install Range to [from, to] as yyyymmdd numbers", () => {
    const bound = bindVariables(QUERY, { from: 20261129, to: 20261217 });
    expect(values(bound)["Install Range"]!.number_values).toEqual([20261129, 20261217]);
  });

  test("derives Install Time (to + 1 day) and Cohort Time (to + 31 days) as UTC ranges", () => {
    const bound = bindVariables(QUERY, { from: 20261129, to: 20261217 });

    expect(values(bound)["Install Time"]!.time_range).toEqual({
      absolute: { start_time: "2026-11-29T00:00:00.000Z", end_time: "2026-12-18T00:00:00.000Z", start_time_fx: null, end_time_fx: null },
      relative: null,
    });
    expect(values(bound)["Cohort Time"]!.time_range?.absolute?.end_time).toBe("2027-01-17T00:00:00.000Z");
  });

  test("forces Store fee % to 0 (the app subtracts the fee itself)", () => {
    expect(values(bindVariables(QUERY, { from: 20261129, to: 20261217 }))["Store fee %"]!.number_values).toEqual([0]);
  });

  test("passes dimension filters as string_values; missing or empty lists mean all", () => {
    const bound = bindVariables(QUERY, { from: 20261129, to: 20261217, network: ["applovin", "unity"], country: [] });

    expect(values(bound).Network!.string_values).toEqual(["applovin", "unity"]);
    expect(values(bound).Country!.string_values).toEqual([]);
    expect(values(bound).Campaign!.string_values).toEqual([]);
  });

  test("keeps other fields of each variable and leaves steps untouched", () => {
    const bound = bindVariables(QUERY, { from: 20261129, to: 20261217 });

    expect(values(bound).Network!.variable_type).toBe("MultipleStrings");
    expect(bound.steps).toBe(QUERY.steps);
  });

  test("does not mutate the original query", () => {
    const before = JSON.stringify(QUERY);
    bindVariables(QUERY, { from: 20261201, to: 20261210, network: ["unity"] });
    expect(JSON.stringify(QUERY)).toBe(before);
  });

  test("fails clearly when the insight lacks a variable the app needs", () => {
    const rest = Object.fromEntries(Object.entries(values(QUERY)).filter(([name]) => name !== "Network"));
    const query = { ...QUERY, variable_values: rest };

    expect(() => bindVariables(query, { from: 20261129, to: 20261217 })).toThrow(/variable "Network"/);
  });
});
