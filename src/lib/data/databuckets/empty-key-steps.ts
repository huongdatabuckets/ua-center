// Workaround for insight 81523 (docs/OPEN-QUESTIONS.md #30). Its "key union" step packs the keys of six steps into
// `all_keys` with plain lookups (k1…k6). When one of those steps has no rows, Databuckets drops the lookup column and,
// with it, the `all_keys` formula, so the whole report comes back empty. An empty step adds no keys, so leaving its
// lookup out of the union gives the same rows: checked cell by cell on 01–02/12/2026 against a run that did not hit it.
import type { DatabucketsQueryModel } from "./bind-variables";

/** The packed key list exploded into report rows. */
const KEY_LIST_ALIAS = "all_keys";

interface SelectItem {
  readonly alias?: string | null;
  readonly aggregation?: string | null;
  readonly previous_column?: { readonly previous_step_index?: number } | null;
  readonly advancedFx?: { readonly script?: string } | null;
}

interface Step {
  readonly select_items?: readonly SelectItem[];
}

const mentions = (text: string, alias: string) => new RegExp(`\\b${alias.replace(/[^\w]/g, "")}\\b`).test(text);

/**
 * The model with the key-union lookups of empty steps removed (items and the script lines that use them), or null
 * when there is nothing safe to remove: no key-union step, no empty input, or a script that still needs a removed key.
 */
export function withoutEmptyKeySteps(model: DatabucketsQueryModel, stepRows: readonly number[]): DatabucketsQueryModel | null {
  const steps = (model as { steps?: readonly Step[] }).steps ?? [];
  const unionAt = steps.findIndex((step) => step.select_items?.some((item) => item.alias === KEY_LIST_ALIAS && item.advancedFx?.script));
  if (unionAt < 0) return null;
  const items = steps[unionAt]!.select_items ?? [];

  const dropped = items.filter((item) => {
    const source = item.previous_column?.previous_step_index;
    return !item.aggregation && item.alias && source !== undefined && stepRows[source] === 0;
  });
  if (dropped.length === 0) return null;
  const droppedAliases = dropped.map((item) => item.alias as string);

  const keyList = items.find((item) => item.alias === KEY_LIST_ALIAS)!;
  const script = (keyList.advancedFx?.script ?? "")
    .split("\n")
    .filter((line) => !droppedAliases.some((alias) => mentions(line, alias)))
    .join("\n");
  if (droppedAliases.some((alias) => mentions(script, alias))) return null;

  const nextItems = items
    .filter((item) => !dropped.includes(item))
    .map((item) => (item === keyList ? { ...item, advancedFx: { ...item.advancedFx, script } } : item));
  const nextSteps = steps.map((step, i) => (i === unionAt ? { ...step, select_items: nextItems } : step));
  return { ...model, steps: nextSteps } as DatabucketsQueryModel;
}
