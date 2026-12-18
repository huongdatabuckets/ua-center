import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { DatabucketsQueryModel } from "./bind-variables";
import { withoutEmptyKeySteps } from "./empty-key-steps";

const SAVED = JSON.parse(readFileSync(join(process.cwd(), "queries/slicemaster.json"), "utf8")) as { query: DatabucketsQueryModel };
type Item = { alias?: string; advancedFx?: { script?: string } };
const steps = (model: DatabucketsQueryModel) => (model as unknown as { steps: { name: string; select_items: Item[] }[] }).steps;
const unionStep = (model: DatabucketsQueryModel) => steps(model).find((s) => s.select_items.some((i) => i.alias === "all_keys"))!;

/** Step rows of the 15–16/12/2026 run: steps 21, 23 and 24 (the keys k3, k5, k6) came out empty. */
const ROWS_15_16 = [1, 201, 1, 1, 5, 5, 62, 62, 80, 2, 63, 0, 0, 378, 378, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 1, 0, 0, 0, 0];

describe("withoutEmptyKeySteps on the saved Slice Master insight", () => {
  test("drops the lookups of empty key steps and their script lines, and nothing else", () => {
    const patched = withoutEmptyKeySteps(SAVED.query, ROWS_15_16)!;

    const union = unionStep(patched);
    expect(union.select_items.map((i) => i.alias)).toEqual(["k0", "k1", "k2", "k4", "all_keys"]);
    const script = union.select_items.find((i) => i.alias === "all_keys")!.advancedFx!.script!;
    expect(script).not.toMatch(/\bk[356]\b/);
    expect(script).toMatch(/\bk4\b/);
    expect(steps(patched).length).toBe(steps(SAVED.query).length);
  });

  test("leaves the saved model untouched", () => {
    const before = JSON.stringify(SAVED.query);
    withoutEmptyKeySteps(SAVED.query, ROWS_15_16);
    expect(JSON.stringify(SAVED.query)).toBe(before);
  });

  test("returns null when no key step is empty, so there is no pointless rerun", () => {
    expect(withoutEmptyKeySteps(SAVED.query, ROWS_15_16.map((n) => Math.max(n, 1)))).toBeNull();
  });

  test("returns null for a model without a key union step", () => {
    expect(withoutEmptyKeySteps({ steps: [], variable_values: {} } as unknown as DatabucketsQueryModel, [0])).toBeNull();
  });
});
