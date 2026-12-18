import { describe, expect, test } from "vitest";
import { makeSyntheticLeaves } from "../../../tests/fixtures/synthetic.ts";
import { LEAF_COLUMNS } from "./columns";
import { toLeafRow } from "./to-leaf-row";
import { DataLoadError } from "./types";

const [SAMPLE] = makeSyntheticLeaves({
  seed: 3,
  lastDate: 20261217,
  days: 1,
  networks: [{ network: "applovin", campaigns: ["AL_US"] }],
  countries: ["US"],
});
const numericRecord = SAMPLE!;
const stringRecord = Object.fromEntries(Object.entries(numericRecord).map(([k, v]) => [k, String(v)]));

function errorOf(fn: () => unknown): DataLoadError {
  try {
    fn();
  } catch (error) {
    if (error instanceof DataLoadError) return error;
    throw error;
  }
  throw new Error("expected a DataLoadError");
}

describe("toLeafRow", () => {
  test("CSV strings and JSON numbers produce the same LeafRow", () => {
    expect(toLeafRow(stringRecord)).toEqual(toLeafRow(numericRecord));
  });

  test("keeps every leaf column with the right types", () => {
    const row = toLeafRow(stringRecord);

    expect(Object.keys(row).sort()).toEqual([...LEAF_COLUMNS].sort());
    expect(row.network).toBe("applovin");
    expect(row.date).toBe(20261217);
    expect(row.costs).toBe(numericRecord.costs);
  });

  test("ignores extra columns such as Databuckets ratios and date_cnt", () => {
    const row = toLeafRow({ ...stringRecord, LTV_D0: "0.5", date_cnt: "1" });
    expect(row).not.toHaveProperty("LTV_D0");
    expect(row).not.toHaveProperty("date_cnt");
  });

  test("names every missing column", () => {
    const partial = Object.fromEntries(Object.entries(stringRecord).filter(([k]) => k !== "costs" && k !== "users_D7"));

    const error = errorOf(() => toLeafRow(partial, "file.csv row 2"));

    expect(error.code).toBe("MISSING_COLUMNS");
    expect(error.message).toContain("costs");
    expect(error.message).toContain("users_D7");
    expect(error.message).toContain("file.csv row 2");
  });

  test("treats empty numeric cells as 0", () => {
    expect(toLeafRow({ ...stringRecord, costs: "", clicks: null }).costs).toBe(0);
    expect(toLeafRow({ ...stringRecord, clicks: null }).clicks).toBe(0);
  });

  test("keeps an empty cohort_age as null (cost-only rows have no cohort)", () => {
    expect(toLeafRow({ ...stringRecord, cohort_age: "" }).cohort_age).toBeNull();
    expect(toLeafRow({ ...stringRecord, cohort_age: "3.0" }).cohort_age).toBe(3);
  });

  test.each([
    ["costs", "abc"],
    ["costs", "Infinity"],
    ["install_att", { value: 1 }],
    ["cohort_age", "-1"],
    ["cohort_age", "2.5"],
    ["date", "2026-12-17"],
    ["date", "20261332"],
  ])("rejects %s = %j with row and column in the message", (column, value) => {
    const error = errorOf(() => toLeafRow({ ...stringRecord, [column]: value }, "row 9"));

    expect(error.code).toBe("INVALID_VALUE");
    expect(error.message).toContain(column);
    expect(error.message).toContain("row 9");
  });

  test("trims dimension values and turns blanks into empty strings", () => {
    const row = toLeafRow({ ...stringRecord, network: " unity ", country: null });
    expect(row.network).toBe("unity");
    expect(row.country).toBe("");
  });

  test("does not mutate the input record", () => {
    const input = { ...stringRecord };
    const snapshot = { ...input };

    toLeafRow(input);

    expect(input).toEqual(snapshot);
  });
});
