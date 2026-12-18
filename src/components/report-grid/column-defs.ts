// Column definitions of the report grid. Group numbers come from getGroupRowAgg (sums of accumulators); each
// metric column reads them through its valueGetter so sorting, column filters and groupAggFiltering see them.
import type { CellStyle, ColDef, DefaultMenuItem, IRowNode } from "ag-grid-community";
import type { MetricDef } from "@/config/metrics";
import { GROUP_DIMENSIONS, GROUP_LABELS } from "@/config/views";
import type { LeafRow } from "@/lib/data/types";
import type { MetricContext } from "@/lib/metrics/accumulator";
import { cachedLeaf, type GroupDimension } from "@/lib/metrics/aggregate";
import { cellPaint, type PaintColors } from "@/lib/metrics/color";
import { metricValue } from "@/lib/metrics/derive";
import { formatMetric } from "@/lib/metrics/format";
import { GROUP_SORT_ID, type SortItem } from "@/lib/url-state/codec";
import { isTotalNode } from "./export";
import { metricColumnOrder, siblingMaxOf, type GroupAgg } from "./grid-model";
import { MetricCell } from "./MetricCell";
import { MetricHeader } from "./headers";

/** AG Grid only filters group rows (groupAggFiltering) on columns with an aggFunc; the numbers come from getGroupRowAgg. */
export const METRIC_AGG = "metric";
export const AGG_FUNCS = { [METRIC_AGG]: () => null };

const NO_PAINT: CellStyle = { backgroundImage: "none", backgroundColor: "transparent", color: "inherit" };

/** Cost Center's ⋮ menu (reference/COSTCENTER-UI.md "Menu ⋮ của cột"). */
export const MAIN_MENU_ITEMS: DefaultMenuItem[] = [
  "sortAscending",
  "sortDescending",
  "sortUnSort",
  "separator",
  "pinSubMenu",
  "separator",
  "autoSizeThis",
  "autoSizeAll",
  "separator",
  "columnChooser",
];

export const isTotalRow = (node: IRowNode | null | undefined): boolean => Boolean(node && isTotalNode(node));

export function nodeValue(node: IRowNode<LeafRow>, metric: MetricDef, ctx: MetricContext): number | null {
  if (node.group || isTotalRow(node)) return (node.aggData as GroupAgg | undefined)?.[metric.id] ?? null;
  return node.data ? metricValue(metric, cachedLeaf(node.data, ctx)) : null;
}

export function sortOf(sort: readonly SortItem[], colId: string): Pick<ColDef, "sort" | "sortIndex"> {
  const index = sort.findIndex((s) => s.colId === colId);
  if (index < 0) return { sort: null, sortIndex: null };
  return { sort: sort[index]!.dir, sortIndex: sort.length > 1 ? index : null };
}

function metricColumn(metric: MetricDef, hide: boolean, sort: readonly SortItem[], ctx: MetricContext, colors: PaintColors): ColDef<LeafRow> {
  return {
    colId: metric.id,
    // Full name in the Columns panel and menus ("Ad Network Installs" vs "Attributed Installs"); two lines in the header.
    headerName: metric.prefix ? `${metric.prefix} ${metric.name}` : metric.name,
    headerComponentParams: {
      innerHeaderComponent: MetricHeader,
      innerHeaderComponentParams: { prefix: metric.prefix, name: metric.name, help: metric.help },
    },
    hide,
    ...sortOf(sort, metric.id),
    aggFunc: METRIC_AGG,
    allowedAggFuncs: [METRIC_AGG],
    enableValue: false,
    filter: "agNumberColumnFilter",
    valueGetter: ({ node }) => (node ? nodeValue(node, metric, ctx) : null),
    valueFormatter: ({ value }) => formatMetric(typeof value === "number" ? value : null, metric.format),
    cellRenderer: MetricCell,
    cellRendererParams: { metric },
    cellStyle: ({ node, value }) => {
      if (isTotalRow(node) || metric.paint.kind === "none") return NO_PAINT;
      const siblings = node.parent?.childrenAfterFilter ?? [];
      const max = siblingMaxOf(siblings, metric.id, (sibling) => nodeValue(sibling, metric, ctx), ctx);
      return { ...NO_PAINT, ...cellPaint(typeof value === "number" ? value : null, max, metric.paint, colors) };
    },
  };
}

/** Grouping dimensions: never shown as columns, only dragged into Row Groups. */
function dimensionColumn(dimension: GroupDimension, groups: readonly GroupDimension[]): ColDef<LeafRow> {
  const index = groups.indexOf(dimension);
  return {
    colId: dimension,
    field: dimension,
    headerName: GROUP_LABELS[dimension],
    hide: true,
    lockVisible: true,
    suppressColumnsToolPanel: false,
    enableRowGroup: true,
    rowGroup: index >= 0,
    rowGroupIndex: index >= 0 ? index : null,
  };
}

export interface ColumnDefsInput {
  readonly metrics: readonly MetricDef[];
  readonly templateIds: readonly string[];
  readonly columns: readonly string[] | null;
  readonly groups: readonly GroupDimension[];
  readonly sort: readonly SortItem[];
  readonly ctx: MetricContext;
  readonly colors: PaintColors;
}

export function buildColumnDefs({ metrics, templateIds, columns, groups, sort, ctx, colors }: ColumnDefsInput): ColDef<LeafRow>[] {
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const order = metricColumnOrder(metrics.map((m) => m.id), templateIds, columns).filter(({ id }) => byId.has(id));
  return [
    ...GROUP_DIMENSIONS.map((dimension) => dimensionColumn(dimension, groups)),
    ...order.map(({ id, hide }) => metricColumn(byId.get(id)!, hide, sort, ctx, colors)),
  ];
}

export const groupColumnSort = (sort: readonly SortItem[]) => sortOf(sort, GROUP_SORT_ID);
