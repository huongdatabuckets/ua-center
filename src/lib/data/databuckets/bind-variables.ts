// Fills the insight's variable_values from LoadParams (docs/DATA.md "Phase 2"). Steps are never touched.
// Variable shapes match insight 81523 as read on 18/12/2026: DoubleNumbers → number_values, TimeRange →
// time_range.absolute (ISO, UTC midnight), MultipleStrings → string_values (empty = all), SingleNumber → number_values.
import { DataLoadError, type LoadParams } from "../types";
import { shiftDays, toUtcIso } from "../yyyymmdd";

export interface DatabucketsVariableValue {
  readonly name?: string;
  readonly variable_type?: string;
  readonly number_values?: readonly number[] | null;
  readonly string_values?: readonly string[] | null;
  readonly time_range?: {
    readonly absolute?: { readonly start_time: string; readonly end_time: string } | null;
    readonly relative?: unknown;
  } | null;
  readonly [field: string]: unknown;
}

export interface DatabucketsQueryModel {
  readonly steps?: unknown;
  readonly variable_values?: Readonly<Record<string, DatabucketsVariableValue>>;
  readonly [field: string]: unknown;
}

/** Days added to `to` for the end of each time range (end is exclusive, so +1 covers the last install day). */
const INSTALL_TIME_END_OFFSET_DAYS = 1;
const COHORT_TIME_END_OFFSET_DAYS = 31;
/** The app applies the store fee itself, so Databuckets must return gross IAP (OPEN-QUESTIONS #2). */
const STORE_FEE_PERCENT = 0;

const absoluteRange = (from: number, endExclusive: number) => ({
  absolute: { start_time: toUtcIso(from), end_time: toUtcIso(endExclusive), start_time_fx: null, end_time_fx: null },
  relative: null,
});

function changesFor(params: LoadParams): Record<string, Partial<DatabucketsVariableValue>> {
  return {
    "Install Range": { number_values: [params.from, params.to] },
    "Install Time": { time_range: absoluteRange(params.from, shiftDays(params.to, INSTALL_TIME_END_OFFSET_DAYS)) },
    "Cohort Time": { time_range: absoluteRange(params.from, shiftDays(params.to, COHORT_TIME_END_OFFSET_DAYS)) },
    "Store fee %": { number_values: [STORE_FEE_PERCENT] },
    // OPEN-QUESTIONS #16: multi-value format to be confirmed with the Databuckets team.
    Network: { string_values: [...(params.network ?? [])] },
    Campaign: { string_values: [...(params.campaign ?? [])] },
    Country: { string_values: [...(params.country ?? [])] },
  };
}

/** Returns a new query with the request bound; the input is left unchanged. */
export function bindVariables(query: DatabucketsQueryModel, params: LoadParams): DatabucketsQueryModel {
  const current = query.variable_values ?? {};
  const bound = Object.fromEntries(
    Object.entries(changesFor(params)).map(([name, change]) => {
      const existing = current[name];
      if (!existing) throw new DataLoadError("UNSUPPORTED", `the insight has no variable "${name}"`);
      return [name, { ...existing, ...change }];
    }),
  );
  return { ...query, variable_values: { ...current, ...bound } };
}
