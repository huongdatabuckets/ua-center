import { describe, expect, test } from "vitest";
import { AVAILABLE_METRICS, METRIC_BY_ID, METRICS } from "./metrics";
import { DEFAULT_TEMPLATE, SUPER_TEMPLATE_ORDER, templateMetrics } from "./templates";

describe("metric registry", () => {
  test("ids are unique and every Super template column is in the registry", () => {
    expect(METRIC_BY_ID.size).toBe(METRICS.length);
    for (const id of SUPER_TEMPLATE_ORDER) expect(METRIC_BY_ID.has(id), id).toBe(true);
  });

  test("columns without data are registered but unavailable", () => {
    for (const id of ["bid", "totalbudget", "dailybudget", "aduv24h", "advertisingoptinrate", "benchmark", "predict", "update", "skaninstalls"]) {
      expect(METRIC_BY_ID.get(id)?.available, id).toBe(false);
    }
  });

  test("milestone metrics carry their milestone", () => {
    expect(METRIC_BY_ID.get("d7roas")?.milestone).toBe(7);
    expect(METRIC_BY_ID.get("d14")?.milestone).toBe(14);
    expect(METRIC_BY_ID.get("spend")?.milestone).toBeUndefined();
  });
});

describe("Super template", () => {
  const ids = templateMetrics(DEFAULT_TEMPLATE).map((m) => m.id);

  test("follows Cost Center order and drops unavailable columns", () => {
    expect(ids.slice(0, 7)).toEqual(["spend", "installs", "attinstalls", "ecpi", "attecpi", "d0ltv", "d1ltv"]);
    expect(ids).not.toContain("bid");
    expect(ids).not.toContain("aduv24h");
  });

  test("hidden-by-default columns from DATA.md are not in the template but still available", () => {
    for (const id of ["d2ltv", "d30ltv", "d30roas", "d0", "d30", "otheripdau", "otherrpm", "otherrpdau", "totalrpdau"]) {
      expect(ids, id).not.toContain(id);
      expect(AVAILABLE_METRICS.some((m) => m.id === id), id).toBe(true);
    }
  });

  test("keeps Cost Center's relative order", () => {
    const order = SUPER_TEMPLATE_ORDER.filter((id) => ids.includes(id));
    expect(ids).toEqual(order);
  });
});
