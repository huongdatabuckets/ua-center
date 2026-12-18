import { describe, expect, test } from "vitest";
import { daysBetween, parseYyyymmdd, shiftDays, todayUtc, toUtcIso } from "./yyyymmdd";

describe("parseYyyymmdd", () => {
  test.each([
    [20261129, 20261129],
    ["20261129", 20261129],
    [" 20261129 ", 20261129],
    ["20261129.0", 20261129],
    [20261129.0, 20261129],
    [20240229, 20240229],
  ])("accepts %j", (input, expected) => {
    expect(parseYyyymmdd(input)).toBe(expected);
  });

  test.each([[20261329], [20261131], [20230229], ["2026-11-29"], ["abc"], [""], [null], [20261129.5], [1129]])(
    "rejects %j",
    (input) => {
      expect(parseYyyymmdd(input)).toBeNull();
    },
  );
});

describe("date arithmetic in UTC", () => {
  test("shiftDays crosses month and year ends", () => {
    expect(shiftDays(20261130, 1)).toBe(20261201);
    expect(shiftDays(20261217, 31)).toBe(20270117);
    expect(shiftDays(20260301, -1)).toBe(20260228);
  });

  test("daysBetween counts whole days from a to b", () => {
    expect(daysBetween(20261129, 20261217)).toBe(18);
    expect(daysBetween(20261217, 20261129)).toBe(-18);
  });

  test("toUtcIso gives midnight UTC", () => {
    expect(toUtcIso(20261129)).toBe("2026-11-29T00:00:00.000Z");
  });
});

test("todayUtc reads the UTC date, not the local one", () => {
  expect(todayUtc(Date.UTC(2026, 11, 18, 23, 59))).toBe(20261218);
});
