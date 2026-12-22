import {
  CellStyleModule,
  ClientSideRowModelApiModule,
  ClientSideRowModelModule,
  ColumnApiModule,
  ColumnAutoSizeModule,
  CsvExportModule,
  ModuleRegistry,
  NumberFilterModule,
  PaginationModule,
  PinnedRowModule,
  RenderApiModule,
  RowApiModule,
  RowStyleModule,
  ScrollApiModule,
  TooltipModule,
  ValidationModule,
  type Module,
} from "ag-grid-community";
import {
  ColumnMenuModule,
  ColumnsToolPanelModule,
  FiltersToolPanelModule,
  LicenseManager,
  RowGroupingModule,
  SideBarModule,
} from "ag-grid-enterprise";

let isSetUp = false;

/** Only the features the report grid uses (docs/PLAN.md step 6), instead of AllEnterpriseModule. */
const MODULES: Module[] = [
  ClientSideRowModelModule,
  ClientSideRowModelApiModule,
  RowGroupingModule,
  SideBarModule,
  ColumnsToolPanelModule,
  FiltersToolPanelModule,
  ColumnMenuModule,
  NumberFilterModule,
  PaginationModule,
  PinnedRowModule,
  CellStyleModule,
  RowStyleModule,
  TooltipModule,
  ColumnAutoSizeModule,
  ColumnApiModule,
  RowApiModule,
  ScrollApiModule,
  // refreshCells: the Total row is redrawn when a column filter changes it.
  RenderApiModule,
  CsvExportModule,
];

/**
 * Registers AG Grid modules once per page load and applies the licence key when present.
 * Without a key AG Grid Enterprise runs in trial mode (watermark + console notice): fine for development,
 * not for handing to users (docs/OPEN-QUESTIONS.md #1). In development ValidationModule names any missing module.
 */
export function ensureAgGridSetup(): void {
  if (isSetUp) return;
  ModuleRegistry.registerModules(process.env.NODE_ENV === "production" ? MODULES : [...MODULES, ValidationModule]);
  const licenseKey = process.env.NEXT_PUBLIC_AG_GRID_LICENSE_KEY;
  if (licenseKey) LicenseManager.setLicenseKey(licenseKey);
  isSetUp = true;
}
