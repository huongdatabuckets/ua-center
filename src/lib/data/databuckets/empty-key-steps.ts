// Workaround for insight 81523 (docs/OPEN-QUESTIONS.md #30). Its "key union" step packs the keys of seven steps into
// `all_keys`: k0 gathered from the step the union reads (cost), k1…k6 as plain lookups. When one of those steps has no
// rows, Databuckets drops the lookup column and, with it, the `all_keys` formula; when the cost step itself is empty the
// union has no row at all. Either way the whole report comes back with no table. An empty step adds no keys, so leaving
// it out of the union gives the same rows: checked cell by cell on 01–02/12/2026 against a run that did not hit it.
import type { DatabucketsQueryModel } from "./bind-variables";

/** The packed key list exploded into report rows. */
const KEY_LIST_ALIAS = "all_keys";
/** How the union gathers the keys of the step it reads. */
const GATHER = "JoinDistinct";

interface SelectItem {
  readonly alias?: string | null;
  readonly aggregation?: string | null;
  readonly previous_column?: { readonly previous_step_index?: number } | null;
  readonly advancedFx?: { readonly script?: string } | null;
}

interface Step {
  readonly dataset?: string | null;
  readonly select_items?: readonly SelectItem[];
}

export type KeyUnionRepair =
  /** Run this model instead: the keys of empty steps are left out of the union. */
  | { readonly kind: "patched"; readonly model: DatabucketsQueryModel }
  /** Every step that feeds the union is empty: the range really has no report rows. */
  | { readonly kind: "no-keys" }
  /** Nothing to repair (no key-union step, no empty input, or a script that cannot be cut safely). */
  | { readonly kind: "none" };

const NONE: KeyUnionRepair = { kind: "none" };
const mentions = (text: string, alias: string) => new RegExp(`\\b${alias.replace(/[^\w]/g, "")}\\b`).test(text);
const sourceOf = (item: SelectItem) => item.previous_column?.previous_step_index;
const stepDataset = (index: number) => `STEP ${index}`;

/** Works out how to run the model so that empty key steps no longer blank the report. */
export function repairKeyUnion(model: DatabucketsQueryModel, stepRows: readonly number[]): KeyUnionRepair {
  const steps = (model as { steps?: readonly Step[] }).steps ?? [];
  const unionAt = steps.findIndex((step) => step.select_items?.some((item) => item.alias === KEY_LIST_ALIAS && item.advancedFx?.script));
  if (unionAt < 0) return NONE;
  const union = steps[unionAt]!;
  const items = union.select_items ?? [];
  const keyList = items.find((item) => item.alias === KEY_LIST_ALIAS)!;
  const keys = items.filter((item) => item !== keyList && item.alias && sourceOf(item) !== undefined);
  if (keys.length === 0 || keys.some((item) => stepRows[sourceOf(item)!] === undefined)) return NONE;

  const kept = keys.filter((item) => stepRows[sourceOf(item)!]! > 0);
  if (kept.length === keys.length) return NONE;
  if (kept.length === 0) return { kind: "no-keys" };

  const droppedAliases = keys.filter((item) => !kept.includes(item)).map((item) => item.alias as string);
  const script = (keyList.advancedFx?.script ?? "")
    .split("\n")
    .filter((line) => !droppedAliases.some((alias) => mentions(line, alias)))
    .join("\n");
  if (droppedAliases.some((alias) => mentions(script, alias))) return NONE;

  // The union must read a step that has rows; when its own step is empty it reads the first key step that is not.
  const reads = keys.find((item) => stepDataset(sourceOf(item)!) === union.dataset);
  const anchor = reads && kept.includes(reads) ? reads : kept[0]!;
  const nextItems = items
    .filter((item) => item === keyList || !keys.includes(item) || kept.includes(item))
    .map((item) => {
      if (item === keyList) return { ...item, advancedFx: { ...item.advancedFx, script } };
      return item === anchor ? { ...item, aggregation: GATHER } : item;
    });
  const nextUnion = { ...union, dataset: stepDataset(sourceOf(anchor)!), select_items: nextItems };
  const nextSteps = steps.map((step, i) => (i === unionAt ? nextUnion : step));
  return { kind: "patched", model: { ...model, steps: nextSteps } as DatabucketsQueryModel };
}
