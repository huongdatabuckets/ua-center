import { describe, expect, test } from "vitest";
import { leaf } from "../../../tests/fixtures/leaf";
import { dataExtent, defaultDateRange } from "./data-extent";

describe("dataExtent", () => {
  test("gives the first and last date and the sorted distinct values of each dimension", () => {
    const rows = [
      leaf({ date: 20261212, network: "unity", campaign: "B", country: "VN" }),
      leaf({ date: 20261205, network: "applovin", campaign: "A", country: "US" }),
      leaf({ date: 20261209, network: "unity", campaign: "A", country: "US" }),
    ];

    expect(dataExtent(rows)).toEqual({
      first: 20261205,
      last: 20261212,
      values: { network: ["applovin", "unity"], campaign: ["A", "B"], country: ["US", "VN"] },
    });
  });

  test("is null without rows", () => {
    expect(dataExtent([])).toBeNull();
  });
});

describe("defaultDateRange", () => {
  const values = { network: [], campaign: [], country: [] };

  test("covers the last 8 days with data", () => {
    expect(defaultDateRange({ first: 20261101, last: 20261218, values })).toEqual({ from: 20261211, to: 20261218 });
  });

  test("does not start before the first date", () => {
    expect(defaultDateRange({ first: 20261215, last: 20261218, values })).toEqual({ from: 20261215, to: 20261218 });
  });
});

describe("dataExtent on large and messy data", () => {
  test("handles more rows than a function can take as arguments", () => {
    const rows = Array.from({ length: 200_000 }, (_, i) => leaf({ date: i % 2 ? 20261201 : 20261217 }));
    const extent = dataExtent(rows)!;
    expect([extent.first, extent.last]).toEqual([20261201, 20261217]);
  });

  test("never offers a blank value as a filter choice", () => {
    const extent = dataExtent([leaf({ campaign: "" }), leaf({ campaign: "AL_US" })])!;
    expect(extent.values.campaign).toEqual(["AL_US"]);
  });
});
