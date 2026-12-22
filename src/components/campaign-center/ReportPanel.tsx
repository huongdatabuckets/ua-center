"use client";

// Toolbar + table of Campaign Intel, with Full screen, Export CSV and the AI panel (docs/SPEC.md step 7).
// Full screen only changes the wrapper's class, so the table is not re-created: open groups, scroll and sort stay.
import { Alert, Spin, theme } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ReportGrid, exportFileName, type ReportGridHandle } from "@/components/report-grid";
import { AVAILABLE_METRICS } from "@/config/metrics";
import { DEFAULT_TEMPLATE, TEMPLATES, templateMetrics } from "@/config/templates";
import type { GroupDimension } from "@/lib/metrics/aggregate";
import type { ReportRows } from "@/lib/metrics/report-rows";
import type { ReportQuery, SortItem } from "@/lib/url-state/codec";
import { AiDrawer } from "./AiDrawer";
import styles from "./campaign-center.module.css";
import { ReportToolbar } from "./ReportToolbar";
import type { ReportResult, ReportState } from "./useReportState";

/** Keeps showing the last finished report while a new one loads, so the table does not flash empty. */
function useLastReport(result: ReportResult): ReportRows | null {
  const [last, setLast] = useState<ReportRows | null>(null);
  const current = result.status === "ready" ? result.report : null;
  if (current && current !== last) setLast(current);
  return current ?? (result.status === "loading" ? last : null);
}

const templateIdsOf = (query: ReportQuery) =>
  templateMetrics(TEMPLATES.find((t) => t.id === query.templateId) ?? DEFAULT_TEMPLATE).map((m) => m.id);

function useFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreen]);
  return [isFullscreen, useCallback(() => setIsFullscreen((on) => !on), [])] as const;
}

interface Props {
  readonly gameId: string;
  readonly state: ReportState;
  readonly query: ReportQuery;
  readonly onRefresh: () => void;
}

export function ReportPanel({ gameId, state, query, onRefresh }: Props) {
  const { result, view, setView } = state;
  const report = useLastReport(result);
  const templateIds = useMemo(() => templateIdsOf(query), [query]);
  const [grid, setGrid] = useState<ReportGridHandle | null>(null);
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [isFullscreen, toggleFullscreen] = useFullscreen();
  const { token } = theme.useToken();

  const onGroupsChange = useCallback((groups: GroupDimension[]) => setView({ ...view, groups }), [view, setView]);
  const onColumnsChange = useCallback((columns: string[] | null) => setView({ ...view, columns }), [view, setView]);
  const onSortChange = useCallback((sort: SortItem[]) => setView({ ...view, sort }), [view, setView]);
  // While a report loads, the table still shows the previous one: exporting then would put the old numbers in a
  // file named after the new dates. Export only what belongs to the query on screen.
  const canExport = grid !== null && result.status === "ready";
  const onExport = useCallback(() => {
    if (canExport) grid.exportCsv(exportFileName(gameId, query.from, query.to));
  }, [canExport, grid, gameId, query]);

  const body = (() => {
    if (result.status === "error") return <Alert type="error" showIcon message="The report could not run" description={result.message} />;
    if (!report) return <Spin style={{ display: "block", padding: 48 }} />;
    return (
      <ReportGrid
        rows={report.rows}
        ctx={report.ctx}
        statuses={report.statuses}
        metrics={AVAILABLE_METRICS}
        templateIds={templateIds}
        groups={view.groups}
        columns={view.columns}
        sort={view.sort}
        loading={result.status === "loading"}
        from={query.from}
        to={query.to}
        fill={isFullscreen}
        onReady={setGrid}
        onGroupsChange={onGroupsChange}
        onColumnsChange={onColumnsChange}
        onSortChange={onSortChange}
      />
    );
  })();

  return (
    <div
      className={isFullscreen ? styles.fullscreen : undefined}
      style={isFullscreen ? { background: token.colorBgContainer } : undefined}
      data-testid="report-panel"
      data-fullscreen={isFullscreen}
    >
      <ReportToolbar
        view={view}
        refreshing={result.status === "loading"}
        canExport={canExport}
        isFullscreen={isFullscreen}
        onViewChange={setView}
        onRefresh={onRefresh}
        onExport={onExport}
        onOpenAi={() => setIsAiOpen(true)}
        onToggleFullscreen={toggleFullscreen}
      />
      <div className={isFullscreen ? styles.fullscreenBody : undefined}>{body}</div>
      <AiDrawer open={isAiOpen} onClose={() => setIsAiOpen(false)} />
    </div>
  );
}
