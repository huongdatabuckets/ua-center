import type { DimensionColumn, SumColumn } from "./columns";

/** Date as a yyyymmdd number, e.g. 20261129 (UTC). */
export type Yyyymmdd = number;

/**
 * One leaf cell: network × campaign × country × date. `date` is the install (cohort) date for cohort columns and
 * the activity date for cost and daily columns. `cohort_age` is null when the row has no cohort (cost-only rows).
 */
export type LeafRow = Readonly<
  Record<DimensionColumn, string> & Record<SumColumn, number> & { date: Yyyymmdd; cohort_age: number | null }
>;

export interface GameInfo {
  readonly id: string;
  readonly name: string;
  readonly bundle: string;
  readonly platform: string;
  readonly publisher: string;
  readonly orgId: number;
  readonly insightId: number;
  readonly files: readonly string[];
}

/** Date range (inclusive) plus "equals" dimension filters; an empty or missing list means all values. */
export interface LoadParams {
  readonly from: Yyyymmdd;
  readonly to: Yyyymmdd;
  readonly network?: readonly string[];
  readonly campaign?: readonly string[];
  readonly country?: readonly string[];
}

export interface DataSource {
  listGames(): Promise<readonly GameInfo[]>;
  load(gameId: string, params: LoadParams): Promise<readonly LeafRow[]>;
  /** Forgets what earlier loads kept, so the next load asks where the data comes from again (Refresh). */
  invalidate?(): void;
}

export type DataLoadErrorCode =
  | "MISSING_COLUMNS"
  | "INVALID_VALUE"
  | "DUPLICATE_KEY"
  | "CSV_PARSE"
  | "FILE_NOT_FOUND"
  | "GAME_NOT_FOUND"
  | "INVALID_PARAMS"
  | "UPSTREAM"
  | "RATE_LIMITED"
  | "UNSUPPORTED";

/** Every data-layer failure. Messages are safe to show to users: they never contain tokens or response bodies. */
export class DataLoadError extends Error {
  constructor(
    readonly code: DataLoadErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "DataLoadError";
  }
}
