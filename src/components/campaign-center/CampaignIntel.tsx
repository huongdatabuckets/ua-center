"use client";

// Campaign Intel tab: form, toolbar and the report table.
import { Alert, Card, Spin } from "antd";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { ReportGrid } from "@/components/report-grid";
import { AVAILABLE_METRICS } from "@/config/metrics";
import { DEFAULT_TEMPLATE, TEMPLATES, templateMetrics } from "@/config/templates";
import type { GroupDimension } from "@/lib/metrics/aggregate";
import type { ReportRows } from "@/lib/metrics/report-rows";
import type { ReportQuery, SortItem } from "@/lib/url-state/codec";
import { ReportForm } from "./ReportForm";
import { ReportToolbar } from "./ReportToolbar";
import { useGameData } from "./useGameData";
import { useReportState, type ReportResult, type ReportState } from "./useReportState";

/** Keeps showing the last finished report while a new one loads, so the table does not flash empty. */
function useLastReport(result: ReportResult): ReportRows | null {
  const [last, setLast] = useState<ReportRows | null>(null);
  const current = result.status === "ready" ? result.report : null;
  if (current && current !== last) setLast(current);
  return current ?? (result.status === "loading" ? last : null);
}

const templateIdsOf = (query: ReportQuery) =>
  templateMetrics(TEMPLATES.find((t) => t.id === query.templateId) ?? DEFAULT_TEMPLATE).map((m) => m.id);

function ReportArea({ state, query }: { state: ReportState; query: ReportQuery }) {
  const { result, view, setView } = state;
  const report = useLastReport(result);
  const templateIds = useMemo(() => templateIdsOf(query), [query]);
  const onGroupsChange = useCallback((groups: GroupDimension[]) => setView({ ...view, groups }), [view, setView]);
  const onColumnsChange = useCallback((columns: string[] | null) => setView({ ...view, columns }), [view, setView]);
  const onSortChange = useCallback((sort: SortItem[]) => setView({ ...view, sort }), [view, setView]);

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
      onGroupsChange={onGroupsChange}
      onColumnsChange={onColumnsChange}
      onSortChange={onSortChange}
    />
  );
}

export function CampaignIntel({ gameId }: { gameId: string }) {
  const gameData = useGameData(gameId);
  const state = useReportState(gameId, gameData);
  const extent = gameData.status === "ready" ? gameData.extent : null;

  return (
    <Card style={{ borderStartStartRadius: 0 }} data-testid="tab-campaign-intel">
      {state.issues.length > 0 && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message="Some settings in this link could not be read and were reset"
          description={<ul style={{ margin: 0, paddingInlineStart: 20 }}>{state.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
          data-testid="link-issues"
        />
      )}
      {gameData.status === "error" && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={gameData.message}
          description={<>Download the CSV from Databuckets into <code>data/</code>, or use Load CSV on <Link href="/">All Apps</Link>.</>}
          data-testid="data-missing"
        />
      )}
      {gameData.status === "ready" && !extent && (
        <Alert type="warning" showIcon style={{ marginBottom: 16 }} message="The data for this game has no rows" />
      )}
      <ReportForm
        key={`${state.queryKey ?? "new"}|${gameData.status}`}
        query={state.query}
        extent={extent}
        running={state.result.status === "loading"}
        onRun={state.run}
      />
      {state.query && (
        <>
          <ReportToolbar
            view={state.view}
            refreshing={state.result.status === "loading"}
            onViewChange={state.setView}
            onRefresh={state.refresh}
          />
          <ReportArea state={state} query={state.query} />
        </>
      )}
    </Card>
  );
}
