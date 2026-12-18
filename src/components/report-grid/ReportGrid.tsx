"use client";

// The Campaign Intel table (docs/SPEC.md "Bảng"). Rows are leaves; AG Grid groups them and asks getGroupRowAgg for
// each group's numbers, which sums leaf accumulators and derives every metric from the sums. Leaves never show:
// the lowest grouped level has no chevron. Groups, shown columns and sort are reported up so they live in the URL.
import type {
  ColDef,
  ColumnMovedEvent,
  ColumnRowGroupChangedEvent,
  ColumnVisibleEvent,
  GetGroupRowAggParams,
  GetRowIdParams,
  GridApi,
  GridReadyEvent,
  IRowNode,
  PostSortRowsParams,
  RowStyle,
  RowClassParams,
  SideBarDef,
  SortChangedEvent,
} from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useThemeMode } from "@/components/layout/theme-mode";
import type { MetricDef } from "@/config/metrics";
import { GROUP_LABELS, sameList } from "@/config/views";
import { leafKey } from "@/lib/data/apply-load-params";
import type { LeafRow, Yyyymmdd } from "@/lib/data/types";
import type { MetricContext } from "@/lib/metrics/accumulator";
import { cachedLeaf, type GroupDimension } from "@/lib/metrics/aggregate";
import type { CampaignStatus } from "@/lib/metrics/campaign-status";
import { DARK_PAINT, LIGHT_PAINT } from "@/lib/metrics/color";
import type { SortItem } from "@/lib/url-state/codec";
import { ensureAgGridSetup } from "./ag-setup";
import { AGG_FUNCS, MAIN_MENU_ITEMS, buildColumnDefs, groupColumnSort, isTotalRow } from "./column-defs";
import { exportGroupLabel, skipInExport, type ExportNode } from "./export";
import { ACC, AUTO_GROUP_COL_ID, columnsFromState, groupAgg, sortFromState, type GroupAgg } from "./grid-model";
import type { ReportGridContext } from "./MetricCell";
import { GroupCell } from "./GroupCell";
import { GroupHeader } from "./headers";
import { gridThemeFor } from "./theme";

ensureAgGridSetup();

const PAGE_SIZES = [10, 20, 30, 50, 100];
const DEFAULT_PAGE_SIZE = 50;
const GROUP_COLUMN_WIDTH = 300;
const GROUP_COLUMN_MIN_WIDTH = 160;
const METRIC_MIN_WIDTH = 140;
const GRID_HEIGHT = "max(520px, calc(100vh - 180px))";
const TOTAL_ROW_STYLE: RowStyle = { fontWeight: 600 };
/** Changes the grid makes itself after new props; only user actions are reported up. */
const PROGRAMMATIC_SOURCES = new Set(["api", "gridOptionsUpdated", "gridInitializing"]);

const SIDE_BAR: SideBarDef = {
  toolPanels: [
    {
      id: "columns",
      labelDefault: "Columns",
      labelKey: "columns",
      iconKey: "columns",
      toolPanel: "agColumnsToolPanel",
      toolPanelParams: { suppressPivotMode: true, suppressValues: true, suppressPivots: true },
    },
    { id: "filters", labelDefault: "Filters", labelKey: "filters", iconKey: "filter", toolPanel: "agFiltersToolPanel" },
  ],
};

const DEFAULT_COL_DEF: ColDef<LeafRow> = {
  minWidth: METRIC_MIN_WIDTH,
  sortable: true,
  resizable: true,
  wrapHeaderText: true,
  mainMenuItems: MAIN_MENU_ITEMS,
};

/** Date level: newest first whatever the sort (Cost Center). AG Grid's contract: reorder `nodes` in place. */
function keepNewestDateFirst({ nodes }: PostSortRowsParams<LeafRow>): void {
  if (nodes[0]?.field !== "date") return;
  nodes.sort((a, b) => Number(b.key) - Number(a.key));
}

const getRowId = ({ data }: GetRowIdParams<LeafRow>) => leafKey(data);
const getRowStyle = ({ node }: RowClassParams<LeafRow>) => (isTotalRow(node) ? TOTAL_ROW_STYLE : undefined);
const sameSort = (a: readonly SortItem[], b: readonly SortItem[]) => JSON.stringify(a) === JSON.stringify(b);

/** What the page outside the grid may ask of it. */
export interface ReportGridHandle {
  readonly exportCsv: (fileName: string) => void;
}

const asExportNode = (node: IRowNode<LeafRow>) => node as unknown as ExportNode;

function exportCsv(api: GridApi<LeafRow>, fileName: string): void {
  api.exportDataAsCsv({
    fileName,
    shouldRowBeSkipped: ({ node }) => skipInExport(asExportNode(node)),
    processRowGroupCallback: ({ node }) => exportGroupLabel(asExportNode(node)),
    // Raw numbers, not the formatted cell text ("$1,079" → 1079.2).
    processCellCallback: ({ value }) => (typeof value === "number" ? String(value) : (value ?? "")),
  });
}

export interface ReportGridProps {
  readonly rows: readonly LeafRow[];
  readonly ctx: MetricContext;
  readonly statuses: ReadonlyMap<string, CampaignStatus>;
  /** Every metric the Columns panel offers, in registry order. */
  readonly metrics: readonly MetricDef[];
  /** Columns the template shows by default, in order. */
  readonly templateIds: readonly string[];
  readonly groups: readonly GroupDimension[];
  readonly columns: readonly string[] | null;
  readonly sort: readonly SortItem[];
  readonly loading: boolean;
  /** Date Range of the report: the mini chart has one point per day. */
  readonly from: Yyyymmdd;
  readonly to: Yyyymmdd;
  /** Fill the parent's height (Full screen) instead of the page height. */
  readonly fill?: boolean;
  readonly onReady?: (handle: ReportGridHandle | null) => void;
  readonly onGroupsChange: (groups: GroupDimension[]) => void;
  readonly onColumnsChange: (columns: string[] | null) => void;
  readonly onSortChange: (sort: SortItem[]) => void;
}

export default function ReportGrid(props: ReportGridProps) {
  const { rows, ctx, statuses, metrics, templateIds, groups, columns, sort, loading, from, to, fill } = props;
  const { onGroupsChange, onColumnsChange, onSortChange, onReady } = props;
  const { mode } = useThemeMode();
  const [api, setApi] = useState<GridApi<LeafRow> | null>(null);
  const context = useMemo<ReportGridContext>(() => ({ ctx, from, to, dark: mode === "dark" }), [ctx, from, to, mode]);

  useEffect(() => {
    if (!api || !onReady) return;
    onReady({ exportCsv: (fileName) => exportCsv(api, fileName) });
    return () => onReady(null);
  }, [api, onReady]);

  const rowData = useMemo(() => [...rows], [rows]);
  const metricIds = useMemo(() => new Set(metrics.map((m) => m.id)), [metrics]);
  const columnDefs = useMemo(
    () => buildColumnDefs({ metrics, templateIds, columns, groups, sort, ctx, colors: mode === "dark" ? DARK_PAINT : LIGHT_PAINT }),
    [metrics, templateIds, columns, groups, sort, ctx, mode],
  );
  const autoGroupColumnDef = useMemo<ColDef<LeafRow>>(
    () => ({
      headerName: groups.map((g) => GROUP_LABELS[g]).join(", "),
      headerComponentParams: { innerHeaderComponent: GroupHeader },
      width: GROUP_COLUMN_WIDTH,
      minWidth: GROUP_COLUMN_MIN_WIDTH,
      // fitCellContents would shrink it to the top level's labels and cut the deeper ones.
      suppressAutoSize: true,
      pinned: "left",
      cellRenderer: GroupCell,
      cellRendererParams: { statuses },
      ...groupColumnSort(sort),
    }),
    [groups, statuses, sort],
  );

  const getGroupRowAgg = useCallback(
    ({ nodes }: GetGroupRowAggParams<LeafRow>): GroupAgg =>
      groupAgg(
        nodes.flatMap((node) => {
          if (node.group) return (node.aggData as GroupAgg | undefined)?.[ACC] ?? [];
          return node.data ? [cachedLeaf(node.data, ctx)] : [];
        }),
        metrics,
      ),
    [ctx, metrics],
  );

  const reportColumns = useCallback(
    (api: GridApi<LeafRow>) => {
      const next = columnsFromState(api.getColumnState(), metricIds, templateIds);
      if (JSON.stringify(next) !== JSON.stringify(columns)) onColumnsChange(next);
    },
    [metricIds, templateIds, columns, onColumnsChange],
  );

  const onSortChanged = useCallback(
    ({ api, source, columns: changed }: SortChangedEvent<LeafRow>) => {
      // The sort arrow takes room in the header: widen sorted columns so their names stay whole.
      const sorted = (changed ?? []).filter((col) => col.getSort() && col.getColId() !== AUTO_GROUP_COL_ID);
      if (sorted.length > 0) api.autoSizeColumns(sorted);
      if (PROGRAMMATIC_SOURCES.has(source)) return;
      const next = sortFromState(api.getColumnState());
      if (!sameSort(next, sort)) onSortChange(next);
    },
    [sort, onSortChange],
  );

  const onColumnRowGroupChanged = useCallback(
    ({ api, source }: ColumnRowGroupChangedEvent<LeafRow>) => {
      if (PROGRAMMATIC_SOURCES.has(source)) return;
      const next = api.getRowGroupColumns().map((col) => col.getColId() as GroupDimension);
      if (!sameList(next, groups)) onGroupsChange(next);
    },
    [groups, onGroupsChange],
  );

  const onColumnVisible = useCallback(
    ({ api, source }: ColumnVisibleEvent<LeafRow>) => {
      if (!PROGRAMMATIC_SOURCES.has(source)) reportColumns(api);
    },
    [reportColumns],
  );

  const onColumnMoved = useCallback(
    ({ api, source, finished }: ColumnMovedEvent<LeafRow>) => {
      if (finished && !PROGRAMMATIC_SOURCES.has(source)) reportColumns(api);
    },
    [reportColumns],
  );

  return (
    <div style={{ height: fill ? "100%" : GRID_HEIGHT }} data-testid="report-grid" data-rows={rows.length}>
      <AgGridReact<LeafRow>
        theme={gridThemeFor(mode)}
        rowData={rowData}
        columnDefs={columnDefs}
        defaultColDef={DEFAULT_COL_DEF}
        autoGroupColumnDef={autoGroupColumnDef}
        groupDisplayType="singleColumn"
        aggFuncs={AGG_FUNCS}
        getGroupRowAgg={getGroupRowAgg}
        grandTotalRow="pinnedBottom"
        groupAggFiltering
        suppressAggFuncInHeader
        postSortRows={keepNewestDateFirst}
        getRowId={getRowId}
        getRowStyle={getRowStyle}
        sideBar={SIDE_BAR}
        pagination
        paginationPageSize={DEFAULT_PAGE_SIZE}
        paginationPageSizeSelector={PAGE_SIZES}
        autoSizeStrategy={{ type: "fitCellContents" }}
        loading={loading}
        context={context}
        onGridReady={({ api: ready }: GridReadyEvent<LeafRow>) => setApi(ready)}
        onSortChanged={onSortChanged}
        onColumnRowGroupChanged={onColumnRowGroupChanged}
        onColumnVisible={onColumnVisible}
        onColumnMoved={onColumnMoved}
      />
    </div>
  );
}
