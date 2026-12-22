import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabucketsQueryModel } from "./bind-variables";
import { repairKeyUnion } from "./empty-key-steps";

const SAVED = JSON.parse(readFileSync(join(process.cwd(), "queries/slicemaster.json"), "utf8")) as { query: DatabucketsQueryModel };
type Item = { alias?: string; aggregation?: string; advancedFx?: { script?: string } };
const steps = (model: DatabucketsQueryModel) => (model as unknown as { steps: { name: string; dataset: string; select_items: Item[] }[] }).steps;
const unionStep = (model: DatabucketsQueryModel) => steps(model).find((s) => s.select_items.some((i) => i.alias === "all_keys"))!;

/** Step rows of the 15–16/12/2026 run: steps 21, 23 and 24 (the keys k3, k5, k6) came out empty. */
const ROWS_15_16 = [1, 201, 1, 1, 5, 5, 62, 62, 80, 2, 63, 0, 0, 378, 378, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0];

/** Step rows of the 17/12/2026 run: cost (steps 4, 5) had not arrived, installs and daily activity had. */
const ROWS_17 = [1, 201, 1, 1, 0, 0, 71, 71, 179, 1, 72, 0, 0, 211, 211, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0];

const patchedModel = (rows: readonly number[]) => {
  const repair = repairKeyUnion(SAVED.query, rows);
  if (repair.kind !== "patched") throw new Error(`expected a patched model, got ${repair.kind}`);
  return repair.model;
};

describe("repairKeyUnion on the saved Slice Master insight", () => {
  test("drops the lookups of empty key steps and their script lines, and nothing else", () => {
    const patched = patchedModel(ROWS_15_16);

    const union = unionStep(patched);
    expect(union.dataset).toBe("STEP 5");
    expect(union.select_items.map((i) => i.alias)).toEqual(["k0", "k1", "k2", "k4", "all_keys"]);
    const script = union.select_items.find((i) => i.alias === "all_keys")!.advancedFx!.script!;
    expect(script).not.toMatch(/\bk[356]\b/);
    expect(script).toMatch(/\bk4\b/);
    expect(steps(patched).length).toBe(steps(SAVED.query).length);
  });

  test("when the cost step the union reads is empty, the union reads the first key step that has rows", () => {
    const union = unionStep(patchedModel(ROWS_17));

    expect(union.dataset).toBe("STEP 19");
    expect(union.select_items.map((i) => [i.alias, i.aggregation ?? null])).toEqual([
      ["k1", "JoinDistinct"],
      ["k2", null],
      ["k4", null],
      ["all_keys", null],
    ]);
    expect(union.select_items.find((i) => i.alias === "all_keys")!.advancedFx!.script).not.toMatch(/\bk[0356]\b/);
  });

  test("leaves the saved model untouched", () => {
    const before = JSON.stringify(SAVED.query);
    repairKeyUnion(SAVED.query, ROWS_15_16);
    repairKeyUnion(SAVED.query, ROWS_17);
    expect(JSON.stringify(SAVED.query)).toBe(before);
  });

  test("reports no keys when every step that feeds the union is empty", () => {
    const rows = ROWS_17.map((n, i) => ([5, 19, 20, 21, 22, 23, 24].includes(i) ? 0 : n));
    expect(repairKeyUnion(SAVED.query, rows)).toEqual({ kind: "no-keys" });
  });

  test("has nothing to repair when no key step is empty, so there is no pointless rerun", () => {
    expect(repairKeyUnion(SAVED.query, ROWS_15_16.map((n) => Math.max(n, 1)))).toEqual({ kind: "none" });
  });

  test("has nothing to repair when the step counts do not cover the key steps", () => {
    expect(repairKeyUnion(SAVED.query, [1, 1])).toEqual({ kind: "none" });
  });

  test("has nothing to repair for a model without a key union step", () => {
    expect(repairKeyUnion({ steps: [], variable_values: {} } as unknown as DatabucketsQueryModel, [0])).toEqual({ kind: "none" });
  });
});
