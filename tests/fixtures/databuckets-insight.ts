// Shape of a Databuckets get_insight response, copied from insight 81523 (read 18/12/2026) with the 30 query steps
// replaced by one placeholder. Only the structure matters for tests; values are the insight's saved defaults.
const timeRange = (start: string, end: string) => ({
  absolute: { start_time: start, end_time: end, start_time_fx: null, end_time_fx: null },
  relative: null,
});

const variable = (name: string, variableType: string, extra: Record<string, unknown>) => ({
  collapse: variableType === "TimeRange" ? null : false,
  name,
  number_values: null,
  string_values: null,
  time_bucket: null,
  time_range: null,
  variable_type: variableType,
  ...extra,
});

export const INSIGHT_81523_LIKE = {
  id: 81523,
  name: "ROAS by campaign · cohort (L2)",
  organization_id: 10064,
  modified_date: "2026-12-18T03:17:33.827523",
  query: {
    steps: [{ id: "s1", name: "placeholder step" }],
    variable_definitions: {},
    variable_values: {
      Campaign: variable("Campaign", "MultipleStrings", { string_values: [] }),
      "Cohort Time": variable("Cohort Time", "TimeRange", {
        time_range: timeRange("2026-11-29T00:00:00.000Z", "2027-01-01T00:00:00.000Z"),
      }),
      Country: variable("Country", "MultipleStrings", { string_values: [] }),
      "Install Range": variable("Install Range", "DoubleNumbers", { number_values: [20261129, 20261202] }),
      "Install Time": variable("Install Time", "TimeRange", {
        time_range: timeRange("2026-11-29T00:00:00.000Z", "2026-12-02T00:00:00.000Z"),
      }),
      Network: variable("Network", "MultipleStrings", { string_values: [] }),
      "Store fee %": variable("Store fee %", "SingleNumber", { number_values: [15] }),
    },
  },
};
