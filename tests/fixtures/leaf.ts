// Hand-built leaf rows for metric tests: every numeric column 0 unless overridden.
import { SUM_COLUMNS } from "../../src/lib/data/columns.ts";
import type { LeafRow } from "../../src/lib/data/types.ts";

const ZEROS = Object.fromEntries(SUM_COLUMNS.map((column) => [column, 0]));

export function leaf(overrides: Partial<LeafRow> = {}): LeafRow {
  return {
    network: "applovin",
    campaign: "AL_US",
    country: "US",
    date: 20261217,
    ...(ZEROS as Omit<LeafRow, "network" | "campaign" | "country" | "date" | "cohort_age">),
    cohort_age: 0,
    ...overrides,
  };
}
