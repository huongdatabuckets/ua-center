"use client";

// Mini chart in the cell popover (docs/SPEC.md "Mini chart", reference/screenshots/10): one value per day of the
// Date Range, computed from the cell's own leaves. Only the ECharts parts used here are loaded.
import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { CanvasRenderer } from "echarts/renderers";
import ReactEChartsCore from "echarts-for-react/lib/core";
import { useMemo } from "react";
import type { MetricFormat } from "@/config/metrics";
import { toUtcIso } from "@/lib/data/yyyymmdd";
import type { DailyPoint } from "@/lib/metrics/daily-series";
import { formatAxisValue, formatMetric } from "@/lib/metrics/format";

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

const LINE_COLOR = "#2196f3";
const WIDTH = 280;
const HEIGHT = 120;
const Y_SPLITS = 3;

export interface MiniChartProps {
  readonly points: readonly DailyPoint[];
  readonly format: MetricFormat;
  readonly dark: boolean;
}

export default function MiniChart({ points, format, dark }: MiniChartProps) {
  const option = useMemo(
    () => ({
      animation: false,
      grid: { left: 52, right: 12, top: 8, bottom: 22 },
      tooltip: {
        trigger: "axis",
        valueFormatter: (value: unknown) => (typeof value === "number" ? formatMetric(value, format) : "–"),
      },
      xAxis: {
        type: "category",
        data: points.map((p) => toUtcIso(p.date).slice(0, 10)),
        boundaryGap: false,
        axisLabel: { fontSize: 10, hideOverlap: true },
        splitLine: { show: true, lineStyle: { type: "dashed" } },
      },
      yAxis: {
        type: "value",
        splitNumber: Y_SPLITS,
        axisLabel: { fontSize: 10, formatter: (value: number) => formatAxisValue(value, format) },
        splitLine: { lineStyle: { type: "dashed" } },
      },
      series: [
        {
          type: "line",
          data: points.map((p) => p.value),
          connectNulls: false,
          symbol: "emptyCircle",
          symbolSize: 5,
          lineStyle: { color: LINE_COLOR, width: 1.5 },
          itemStyle: { color: LINE_COLOR },
        },
      ],
    }),
    [points, format],
  );

  return (
    <ReactEChartsCore
      echarts={echarts}
      option={option}
      theme={dark ? "dark" : undefined}
      style={{ width: WIDTH, height: HEIGHT }}
      opts={{ renderer: "canvas" }}
    />
  );
}
