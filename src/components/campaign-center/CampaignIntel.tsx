"use client";

// Campaign Intel tab: form, toolbar and the report area. Step 6 puts the grid where ReportPlaceholder is.
import { Alert, Card, Empty, Spin, Typography } from "antd";
import Link from "next/link";
import { VIEW_GROUPS } from "@/config/views";
import { groupRowsBy, type GroupDimension } from "@/lib/metrics/aggregate";
import { ReportForm } from "./ReportForm";
import { ReportToolbar } from "./ReportToolbar";
import { useGameData } from "./useGameData";
import { useReportState, type ReportResult } from "./useReportState";

function ReportPlaceholder({ result, topLevel }: { result: ReportResult; topLevel: GroupDimension }) {
  if (result.status === "loading") return <Spin style={{ display: "block", padding: 48 }} />;
  if (result.status === "error") return <Alert type="error" showIcon message="The report could not run" description={result.message} />;
  if (result.status !== "ready") return null;
  const { rows } = result.report;
  const groups = groupRowsBy(rows, topLevel).size;
  return (
    <Empty
      description={
        <Typography.Text type="secondary" data-testid="report-summary" data-rows={rows.length}>
          {`${rows.length.toLocaleString("en-US")} rows · ${groups.toLocaleString("en-US")} ${topLevel} groups. The table is being built.`}
        </Typography.Text>
      }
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
          <ReportPlaceholder result={state.result} topLevel={VIEW_GROUPS[state.view.view][0]!} />
        </>
      )}
    </Card>
  );
}
