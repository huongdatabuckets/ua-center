import { describe, expect, test } from "vitest";
import { makeSyntheticLeaves } from "../../../tests/fixtures/synthetic.ts";
import { applyLoadParams, assertUniqueLeafKeys, leafKey, validateLoadParams } from "./apply-load-params";
import { toLeafRow } from "./to-leaf-row";
import { DataLoadError } from "./types";

const ROWS = makeSyntheticLeaves({
  seed: 5,
  lastDate: 20261217,
  days: 5,
  networks: [
    { network: "applovin", campaigns: ["AL_1", "AL_2"] },
    { network: "unity", campaigns: ["UN_1"] },
  ],
  countries: ["US", "DE"],
}).map((r) => toLeafRow(r));

describe("validateLoadParams", () => {
  test("accepts a valid range and keeps dimension lists", () => {
    const params = { from: 20261213, to: 20261217, network: ["applovin"] };
    expect(validateLoadParams(params)).toEqual(params);
  });

  test.each([
    [{ from: 20261217, to: 20261213 }, /from .* after to/],
    [{ from: 20261332, to: 20261217 }, /from/],
    [{ from: 20261213, to: "x" }, /to/],
    [{ from: 20261213, to: 20261217, country: "US" }, /country must be a list/],
    [{ from: 20261213, to: 20261217, campaign: [""] }, /campaign/],
  ])("rejects %j", (params, message) => {
    expect(() => validateLoadParams(params)).toThrow(message);
    expect(() => validateLoadParams(params)).toThrow(DataLoadError);
  });
});

describe("applyLoadParams", () => {
  test("keeps both ends of the date range", () => {
    const rows = applyLoadParams(ROWS, { from: 20261214, to: 20261216 });
    expect(new Set(rows.map((r) => r.date))).toEqual(new Set([20261214, 20261215, 20261216]));
  });

  test("filters dimensions with 'equals' (any of the listed values), AND across dimensions", () => {
    const rows = applyLoadParams(ROWS, { from: 20261213, to: 20261217, network: ["applovin"], country: ["DE"] });

    expect(rows.length).toBe(2 * 5);
    expect(rows.every((r) => r.network === "applovin" && r.country === "DE")).toBe(true);
  });

  test("an empty or missing list means all values", () => {
    expect(applyLoadParams(ROWS, { from: 20261213, to: 20261217, network: [] })).toHaveLength(ROWS.length);
  });

  test("returns a new array and leaves the input untouched", () => {
    const before = [...ROWS];
    const rows = applyLoadParams(ROWS, { from: 20261213, to: 20261217 });

    expect(rows).not.toBe(ROWS);
    expect(ROWS).toEqual(before);
  });
});

describe("leaf keys", () => {
  test("leafKey joins the four dimensions", () => {
    expect(leafKey(ROWS[0]!)).toBe(`${ROWS[0]!.network}:${ROWS[0]!.campaign}:${ROWS[0]!.country}:${ROWS[0]!.date}`);
  });

  test("assertUniqueLeafKeys names the duplicated key and its source", () => {
    expect(() => assertUniqueLeafKeys([ROWS[0]!, ROWS[1]!, ROWS[0]!], "slice.csv")).toThrow(
      new RegExp(`duplicate leaf .*${leafKey(ROWS[0]!)}.*slice\\.csv`),
    );
    expect(() => assertUniqueLeafKeys(ROWS, "slice.csv")).not.toThrow();
  });
});
