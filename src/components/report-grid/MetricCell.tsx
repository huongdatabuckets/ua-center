"use client";

// Metric cell: the formatted value, and on group rows above the Date level a small chart button that opens the
// mini chart of that cell (docs/SPEC.md "Mini chart").
import { LineChartOutlined } from "@ant-design/icons";
import { Popover, Spin } from "antd";
import type { CustomCellRendererProps } from "ag-grid-react";
import dynamic from "next/dynamic";
import { useMemo, useState, type MouseEvent } from "react";
import type { MetricDef } from "@/config/metrics";
import type { LeafRow, Yyyymmdd } from "@/lib/data/types";
import type { MetricContext } from "@/lib/metrics/accumulator";
import { dailySeries } from "@/lib/metrics/daily-series";
import { isTotalNode } from "./export";
import styles from "./report-grid.module.css";

const MiniChart = dynamic(() => import("./MiniChart"), { ssr: false, loading: () => <Spin size="small" /> });

/** Grid-wide values the cell needs, passed through AG Grid's `context`. */
export interface ReportGridContext {
  readonly ctx: MetricContext;
  readonly from: Yyyymmdd;
  readonly to: Yyyymmdd;
  readonly dark: boolean;
}

export interface MetricCellParams {
  readonly metric: MetricDef;
}

function ChartContent({ leaves, metric, context }: { leaves: readonly LeafRow[]; metric: MetricDef; context: ReportGridContext }) {
  const points = useMemo(
    () => dailySeries(leaves, metric.id, context.from, context.to, context.ctx),
    [leaves, metric.id, context],
  );
  return <MiniChart points={points} format={metric.format} dark={context.dark} />;
}

export function MetricCell(props: CustomCellRendererProps<LeafRow, number | null, ReportGridContext> & MetricCellParams) {
  const { node, value, valueFormatted, metric, context } = props;
  const [open, setOpen] = useState(false);
  const hasChart = node.group === true && node.field !== "date" && !isTotalNode(node) && typeof value === "number";

  const leaves = useMemo(
    () => (open ? (node.allLeafChildren ?? []).flatMap((child) => (child.data ? [child.data] : [])) : []),
    [open, node],
  );

  return (
    <span className={styles.metricCell}>
      <span className={styles.metricValue}>{valueFormatted ?? ""}</span>
      {hasChart && (
        <Popover
          open={open}
          onOpenChange={setOpen}
          trigger="click"
          placement="top"
          title={metric.prefix ? `${metric.prefix} ${metric.name}` : metric.name}
          content={open ? <ChartContent leaves={leaves} metric={metric} context={context} /> : null}
          destroyOnHidden
        >
          <button
            type="button"
            className={styles.chartButton}
            aria-label={`Chart of ${metric.name}`}
            data-testid="mini-chart-button"
            onClick={(event: MouseEvent) => event.stopPropagation()}
          >
            <LineChartOutlined />
          </button>
        </Popover>
      )}
    </span>
  );
}
