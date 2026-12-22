"use client";

// The Campaign Intel table (docs/SPEC.md "Bảng"). Rows are leaves; AG Grid groups them and asks getGroupRowAgg for
// each group's numbers, which sums leaf accumulators and derives every metric from the sums. Leaves never show:
// the lowest grouped level has no chevron. Groups, shown columns and sort are reported up so they live in the URL.
import type {
  ColDef,
  GetGroupRowAggParams,
  GetRowIdParams,
  GridApi,
  GridReadyEvent,
  IRowNode,
  ModelUpdatedEvent,
  PostSortRowsParams,
  RowStyle,
  RowClassParams,
  SideBarDef,
} from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useThemeMode } from "@/components/layout/theme-mode";
import type { MetricDef } from "@/config/metrics";
import { GROUP_LABELS } from "@/config/views";
import { leafKey } from "@/lib/data/apply-load-params";
import type { LeafRow, Yyyymmdd } from "@/lib/data/types";
import type { MetricContext } from "@/lib/metrics/accumulator";
import { cachedLeaf, type GroupDimension } from "@/lib/metrics/aggregate";
import type { CampaignStatus } from "@/lib/metrics/campaign-status";
import { DARK_PAINT, LIGHT_PAINT } from "@/lib/metrics/color";
import type { SortItem } from "@/lib/url-state/codec";
import { ensureAgGridSetup } from "./ag-setup";
import { AGG_FUNCS, MAIN_MENU_ITEMS, buildColumnDefs, dimensionCellText, groupColumnSort, isDimensionColumn, isTotalRow } from "./column-defs";
import { csvSafe, exportGroupLabel, skipInExport, type ExportNode } from "./export";
import { filteredTotal, sameTotal, type FilteredNode } from "./filtered-total";
import { ACC, groupAgg, type GroupAgg } from "./grid-model";
import type { ReportGridContext } from "./MetricCell";
import { GroupCell } from "./GroupCell";
import { GroupHeader } from "./headers";
import { gridThemeFor } from "./theme";
import { useViewSync } from "./useViewSync";

ensureAgGridSetup();

const PAGE_SIZES = [10, 20, 30, 50, 100];
const DEFAULT_PAGE_SIZE = 50;
const GROUP_COLUMN_WIDTH = 300;
const GROUP_COLUMN_MIN_WIDTH = 160;
const METRIC_MIN_WIDTH = 140;
const GRID_HEIGHT = "max(520px, calc(100vh - 180px))";
const TOTAL_ROW_STYLE: RowStyle = { fontWeight: 600 };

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

/** The parts of AG Grid's row node that writing the Total needs. */
interface AggNode {
  aggData?: unknown;
  readonly sibling?: AggNode;
}

/** The node above the top-level rows; the Total row shows its numbers. */
function rootNodeOf(grid: GridApi<LeafRow>): AggNode | null {
  let root: IRowNode<LeafRow> | null = null;
  grid.forEachNode((node) => {
    if (!root && node.level === 0) root = node.parent;
  });
  return root as AggNode | null;
}

/** The Total row as pinned to the bottom of the table: AG Grid keeps it as a node of its own. */
function pinnedTotalOf(grid: GridApi<LeafRow>): AggNode | null {
  for (let index = 0; index < grid.getPinnedBottomRowCount(); index += 1) {
    const node = grid.getPinnedBottomRow(index);
    if (node?.footer) return node as unknown as AggNode;
  }
  return null;
}

/** What the page outside the grid may ask of it. */
export interface ReportGridHandle {
  readonly exportCsv: (fileName: string) => void;
}

const asExportNode = (node: IRowNode<LeafRow>) => node as unknown as ExportNode;

function exportCsv(api: GridApi<LeafRow>, fileName: string): void {
  api.exportDataAsCsv({
    fileName,
    shouldRowBeSkipped: ({ node }) => skipInExport(asExportNode(node)),
    processRowGroupCallback: ({ node }) => csvSafe(exportGroupLabel(asExportNode(node))),
    // Raw numbers, not the formatted cell text ("$1,079" → 1079.2); text is defused against formula injection.
    processCellCallback: ({ value, node, column }) => {
      const colId = column.getColId();
      if (isDimensionColumn(colId)) return csvSafe(dimensionCellText(colId, value, node));
      return typeof value === "number" ? String(value) : csvSafe(String(value ?? ""));
    },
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

  /**
   * After every filter, sort or data change. AG Grid sums the Total before it applies column filters to the group
   * rows and reads the Total's cells straight from that sum, so while a column filter is on the sum is replaced by
   * the Total of the rows the filter kept. Without a filter AG Grid's own sum (worked out again on each change of
   * the filter or the data) stands.
   */
  const onModelUpdated = useCallback(
    ({ api: grid }: ModelUpdatedEvent<LeafRow>) => {
      if (!grid.isAnyFilterPresent()) return;
      const root = rootNodeOf(grid);
      if (!root) return;
      const next = filteredTotal((visit) => grid.forEachNodeAfterFilter((node) => visit(node as FilteredNode)), ctx, metrics);
      if (sameTotal(root.aggData as GroupAgg | undefined, next)) return;
      // Three nodes hold the Total: the root, its footer, and the copy of the footer pinned to the bottom.
      const holders = [root, root.sibling, pinnedTotalOf(grid)].filter((node) => node != null);
      for (const node of holders) node.aggData = next;
      grid.refreshCells({ rowNodes: holders as unknown as IRowNode<LeafRow>[], force: true });
    },
    [ctx, metrics],
  );

  const events = useViewSync({ metricIds, templateIds, columns, groups, sort, onColumnsChange, onGroupsChange, onSortChange });

  return (
    <div style={{ height: fill ? "100%" : GRID_HEIGHT }} data-testid="report-grid" data-rows={rows.length} data-loading={loading}>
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
        onModelUpdated={onModelUpdated}
        onSortChanged={events.onSortChanged}
        onColumnRowGroupChanged={events.onColumnRowGroupChanged}
        onColumnVisible={events.onColumnVisible}
        onColumnMoved={events.onColumnMoved}
      />
    </div>
  );
}
