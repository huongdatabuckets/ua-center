import { themeQuartz } from "ag-grid-community";

/** Quartz theme with Cost Center measurements (reference/COSTCENTER-UI.md, "Bảng"). Dark variant comes in step 6. */
export const reportGridTheme = themeQuartz.withParams({
  fontFamily: "var(--font-table)",
  fontSize: 14,
  headerFontWeight: 500,
  foregroundColor: "#181d1f",
  accentColor: "#2196f3",
  rowHeight: 41,
  headerHeight: 48,
  cellHorizontalPadding: 12,
  rowGroupIndentSize: 14,
  wrapperBorderRadius: 8,
  sideBarPanelWidth: 250,
});
