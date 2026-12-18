// Leaf-table columns of the insight "ROAS by campaign · cohort (L2)" (docs/DATA.md "Cột bảng lá").
// Names checked against the final step of insight 81523 on 18/12/2026. CSV and API rows share this list.

export const COHORT_MILESTONES = [0, 1, 2, 3, 7, 14, 30] as const;
export type CohortMilestone = (typeof COHORT_MILESTONES)[number];

export const DIMENSION_COLUMNS = ["network", "campaign", "country"] as const;
export type DimensionColumn = (typeof DIMENSION_COLUMNS)[number];

type CohortColumn = `Ad_rev_D${CohortMilestone}` | `IAP_rev_D${CohortMilestone}` | `users_D${CohortMilestone}`;

const COHORT_COLUMNS = COHORT_MILESTONES.flatMap((n) => [`Ad_rev_D${n}`, `IAP_rev_D${n}`, `users_D${n}`]) as CohortColumn[];

/** Columns that are summed when rows are grouped. */
export const SUM_COLUMNS = [
  "costs", "install_adnetwork", "install_att", "impressions", "clicks",
  ...COHORT_COLUMNS,
  "acc_ad_rev", "acc_iap_rev", "cohort_paid_users",
  "dau", "session_total", "time_total", "ad_rev", "ad_cnt",
  "inter_rev", "inter_cnt", "reward_rev", "reward_cnt", "other_rev", "other_cnt",
  "iap_rev", "iap_cnt", "daily_paid_users",
] as const;
export type SumColumn = (typeof SUM_COLUMNS)[number];

/** Every column a leaf row must carry, in CSV order. Other columns (ratios, date_cnt) are ignored. */
export const LEAF_COLUMNS = [...DIMENSION_COLUMNS, "date", ...SUM_COLUMNS, "cohort_age"] as const;

export const findMissingColumns = (present: Iterable<string>): string[] => {
  const have = new Set(present);
  return LEAF_COLUMNS.filter((column) => !have.has(column));
};
