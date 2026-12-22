"use client";

// Campaign Intel tab: form, toolbar and the report table.
import { Alert, Card } from "antd";
import Link from "next/link";
import { useCallback, useRef } from "react";
import type { ReportQuery } from "@/lib/url-state/codec";
import { ReportForm } from "./ReportForm";
import { ReportPanel } from "./ReportPanel";
import { useGameData } from "./useGameData";
import { useReportState } from "./useReportState";

export function CampaignIntel({ gameId }: { gameId: string }) {
  const state = useReportState(gameId, useGameData(gameId));
  // The form follows the data the report on screen was read against.
  const { gameData } = state;
  const extent = gameData.status === "ready" ? gameData.extent : null;
  // What the form would run right now. Refresh uses it, so a changed Store fee or filter is not silently ignored.
  const draft = useRef<ReportQuery | null>(null);
  const onDraft = useCallback((query: ReportQuery | null) => {
    draft.current = query;
  }, []);
  const { refresh } = state;
  const onRefresh = useCallback(() => refresh(draft.current ?? undefined), [refresh]);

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
        onDraft={onDraft}
      />
      {state.query && <ReportPanel gameId={gameId} state={state} query={state.query} onRefresh={onRefresh} />}
    </Card>
  );
}
