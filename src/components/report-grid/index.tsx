"use client";

// The only entry point of report-grid: the rest of the app never imports AG Grid directly (CLAUDE.md "Kiến trúc").
// AG Grid touches `window`, so the grid renders on the client only.
import { Spin } from "antd";
import dynamic from "next/dynamic";

export type { ReportGridHandle, ReportGridProps } from "./ReportGrid";
export { exportFileName } from "./export";

export const ReportGrid = dynamic(() => import("./ReportGrid"), {
  ssr: false,
  loading: () => <Spin style={{ display: "block", padding: 48 }} />,
});
