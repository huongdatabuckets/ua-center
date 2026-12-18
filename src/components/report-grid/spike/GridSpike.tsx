"use client";
// TEMPORARY (delete at the end of step 6). Proves the AG Grid 37 behaviours listed in docs/PLAN.md step 1,
// checked by e2e/grid-spike.spec.ts. SYNTHETIC data only.
import type {
  ColDef,
  GetGroupRowAggParams,
  GridApi,
  GridReadyEvent,
  IRowNode,
  PostSortRowsParams,
  ProcessRowGroupForExportParams,
  ShouldRowBeSkippedParams,
  ValueGetterParams,
} from "ag-grid-community";
import { AgGridReact } from "ag-grid-react";
import { useCallback, useMemo, useState } from "react";
import { ensureAgGridSetup } from "../ag-setup";
import { reportGridTheme } from "../theme";
import { SpikeGroupCell } from "./SpikeGroupCell";
import { addAcc, leafAcc, makeSpikeRows, toAgg, ZERO_ACC, type SpikeAcc, type SpikeAgg, type SpikeLeaf } from "./spike-data";

ensureAgGridSetup();

const DIMENSIONS = [
  { field: "network", headerName: "Ad Network" },
  { field: "campaign", headerName: "Campaign" },
  { field: "country", headerName: "Country" },
  { field: "date", headerName: "Date" },
] as const;
const GROUP_HEADER = DIMENSIONS.map((d) => d.headerName).join(", ");
const PAGE_SIZES = [10, 20, 30, 50, 100];
const FILTER_THRESHOLD = 100_000;

/**
 * Marks metric columns as "value" columns. AG Grid only applies groupAggFiltering to columns with an aggFunc;
 * the numbers themselves always come from getGroupRowAgg (which takes precedence over any aggFunc).
 * allowedAggFuncs stops users switching the column to sum / avg from the menu.
 */
const METRIC_AGG = "metric";
const aggFuncs = { [METRIC_AGG]: () => null };
const metricColumn: ColDef<SpikeLeaf> = { aggFunc: METRIC_AGG, allowedAggFuncs: [METRIC_AGG], filter: "agNumberColumnFilter" };

const accOf = (node: IRowNode<SpikeLeaf>): SpikeAcc =>
  node.group ? ((node.aggData as SpikeAgg | undefined)?.__acc ?? ZERO_ACC) : node.data ? leafAcc(node.data) : ZERO_ACC;

const getGroupRowAgg = ({ nodes }: GetGroupRowAggParams<SpikeLeaf>): SpikeAgg =>
  toAgg(nodes.reduce((acc, node) => addAcc(acc, accOf(node)), ZERO_ACC));

/** Group rows read the aggregate (needed so sorting AND groupAggFiltering see it); leaf rows compute their own. */
const metricGetter = (key: keyof Omit<SpikeAgg, "__acc">) => (params: ValueGetterParams<SpikeLeaf>) => {
  if (params.node?.group) return (params.node.aggData as SpikeAgg | undefined)?.[key] ?? null;
  return params.data ? toAgg(leafAcc(params.data))[key] : null;
};

const isGrandTotal = (node: IRowNode<SpikeLeaf> | null | undefined): boolean =>
  Boolean(node && (node.rowPinned === "bottom" || node.footer || node.level < 0));

/** AG Grid sorts sibling arrays in place; this callback must mutate `nodes` (API contract). */
function keepNewestDateFirst({ nodes }: PostSortRowsParams<SpikeLeaf>): void {
  if (nodes[0]?.field !== "date") return;
  nodes.sort((a, b) => Number(b.key) - Number(a.key));
}

function isShownInTree(node: IRowNode<SpikeLeaf>): boolean {
  for (let parent = node.parent; parent && parent.level >= 0; parent = parent.parent) {
    if (!parent.expanded) return false;
  }
  return true;
}

/** Cost Center "Expand all visible groups": open one more level for the groups shown on the current page. */
function expandVisibleGroups(api: GridApi<SpikeLeaf>): void {
  const first = api.getFirstDisplayedRowIndex();
  const last = api.getLastDisplayedRowIndex();
  for (let i = first; i <= last; i++) {
    const node = api.getDisplayedRowAtIndex(i);
    if (node?.group && !node.leafGroup && !node.expanded) node.expanded = true;
  }
  api.onGroupExpandedOrCollapsed();
}

function ltvCheck(api: GridApi<SpikeLeaf>): string {
  const problems: string[] = [];
  let differsFromMean = false;
  api.forEachNode((node) => {
    if (node.level !== 0 || !node.group) return;
    const direct = toAgg((node.allLeafChildren ?? []).reduce((acc, leaf) => addAcc(acc, accOf(leaf)), ZERO_ACC)).ltv7;
    const shown = (node.aggData as SpikeAgg).ltv7;
    if (direct === null ? shown !== null : Math.abs((shown ?? NaN) - direct) > 1e-9) problems.push(String(node.key));
    const childLtvs = (node.childrenAfterGroup ?? []).map((c) => (c.aggData as SpikeAgg).ltv7).filter((v) => v !== null);
    const mean = childLtvs.reduce((s, v) => s + v, 0) / (childLtvs.length || 1);
    if (shown !== null && Math.abs(mean - shown) > 1e-6) differsFromMean = true;
  });
  if (problems.length > 0) return `ltv-check: mismatch in ${problems.join(", ")}`;
  return differsFromMean ? "ltv-check: ok" : "ltv-check: parent equals mean of children (inconclusive)";
}

export default function GridSpike() {
  const rowData = useMemo(() => makeSpikeRows(), []);
  const [api, setApi] = useState<GridApi<SpikeLeaf> | null>(null);
  const [status, setStatus] = useState("loading");
  const [ltvStatus, setLtvStatus] = useState("ltv-check: pending");
  const [exportPreview, setExportPreview] = useState("");

  const columnDefs = useMemo<ColDef<SpikeLeaf>[]>(
    () => [
      ...DIMENSIONS.map((d) => ({ field: d.field, headerName: d.headerName, rowGroup: true, hide: true })),
      { ...metricColumn, colId: "costs", headerName: "Cost", sort: "desc", valueGetter: metricGetter("costs") },
      { ...metricColumn, colId: "install_att", headerName: "Attributed Installs", valueGetter: metricGetter("install_att") },
      { ...metricColumn, colId: "ltv7", headerName: "LTV D7", valueGetter: metricGetter("ltv7") },
    ],
    [],
  );

  const onGridReady = useCallback(
    (event: GridReadyEvent<SpikeLeaf>) => {
      setApi(event.api);
      setStatus(`rows: ${rowData.length}`);
    },
    [rowData.length],
  );

  const previewExport = useCallback(() => {
    if (!api) return;
    const csv = api.getDataAsCsv({
      shouldRowBeSkipped: ({ node }: ShouldRowBeSkippedParams) => !isGrandTotal(node) && (!node.group || !isShownInTree(node)),
      // The group column of every group row, the pinned grand total included, goes through this callback.
      processRowGroupCallback: ({ node }: ProcessRowGroupForExportParams) => (isGrandTotal(node) ? "Total" : (node.key ?? "")),
    });
    setExportPreview(csv ?? "");
  }, [api]);

  return (
    <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 8, height: "100vh", boxSizing: "border-box" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <strong>AG Grid spike (synthetic data)</strong>
        <span data-testid="spike-ready">{status}</span>
        <span data-testid="ltv-check">{ltvStatus}</span>
        <button type="button" disabled={!api} onClick={() => api && expandVisibleGroups(api)}>Expand all visible groups</button>
        <button
          type="button"
          disabled={!api}
          onClick={() =>
            api
              ?.setColumnFilterModel("costs", { filterType: "number", type: "greaterThan", filter: FILTER_THRESHOLD })
              .then(() => api.onFilterChanged())
          }
        >
          Filter Cost &gt; 100000
        </button>
        <button type="button" disabled={!api} onClick={previewExport}>Preview export</button>
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <AgGridReact<SpikeLeaf>
          theme={reportGridTheme}
          rowData={rowData}
          columnDefs={columnDefs}
          defaultColDef={{ minWidth: 140, sortable: true, resizable: true }}
          autoGroupColumnDef={{ headerName: GROUP_HEADER, width: 300, minWidth: 160, pinned: "left", cellRenderer: SpikeGroupCell }}
          groupDisplayType="singleColumn"
          aggFuncs={aggFuncs}
          getGroupRowAgg={getGroupRowAgg}
          grandTotalRow="pinnedBottom"
          groupAggFiltering
          postSortRows={keepNewestDateFirst}
          suppressAggFuncInHeader
          sideBar={["columns", "filters"]}
          pagination
          paginationPageSize={50}
          paginationPageSizeSelector={PAGE_SIZES}
          onGridReady={onGridReady}
          onFirstDataRendered={(event) => setLtvStatus(ltvCheck(event.api))}
        />
      </div>
      <pre data-testid="export-preview" style={{ maxHeight: 120, overflow: "auto", margin: 0 }}>{exportPreview}</pre>
    </div>
  );
}
