import { colorSchemeDark, themeQuartz } from "ag-grid-community";
import type { ThemeMode } from "@/components/layout/theme-mode";

/** Cost Center measurements (reference/COSTCENTER-UI.md, "Bảng"). */
const SIZES = {
  fontFamily: "var(--font-table)",
  fontSize: 14,
  headerFontWeight: 500,
  accentColor: "#2196f3",
  rowHeight: 41,
  headerHeight: 48,
  cellHorizontalPadding: 12,
  rowGroupIndentSize: 14,
  wrapperBorderRadius: 8,
  sideBarPanelWidth: 250,
} as const;

const LIGHT = themeQuartz.withParams({ ...SIZES, foregroundColor: "#181d1f" });
const DARK = themeQuartz.withPart(colorSchemeDark).withParams(SIZES);

export const gridThemeFor = (mode: ThemeMode) => (mode === "dark" ? DARK : LIGHT);
