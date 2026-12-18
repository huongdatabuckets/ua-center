"use client";

// All Apps page (docs/SPEC.md): one card per game with Avg. Daily Cost / Rev from the data at hand, and
// "Load CSV" to use a freshly downloaded export for this session (OPEN-QUESTIONS #14).
import { UploadOutlined } from "@ant-design/icons";
import { App, Avatar, Button, Card, Col, Row, Statistic, Tag, Typography, Upload } from "antd";
import Link from "next/link";
import { useEffect, useState } from "react";
import { platformLabel } from "@/config/games";
import { CAMPAIGN_CENTER_SLUG, sectionHref } from "@/config/sections";
import { DataLoadError, type GameInfo } from "@/lib/data/types";
import { ALL_DATES } from "@/lib/data/uploaded-source";
import { toUtcIso } from "@/lib/data/yyyymmdd";
import { formatMetric } from "@/lib/metrics/format";
import { summarizeGame, type GameSummary } from "@/lib/metrics/game-summary";
import { useDataSource } from "@/components/data/DataProvider";

type CardState = { status: "loading" } | { status: "ready"; summary: GameSummary } | { status: "error"; message: string };

const isoDay = (date: number) => toUtcIso(date).slice(0, 10);

function useGameSummaries(games: readonly GameInfo[]): Record<string, CardState> {
  const { source, version } = useDataSource();
  const [states, setStates] = useState<{ version: number; byGame: Record<string, CardState> }>({ version: -1, byGame: {} });

  useEffect(() => {
    let cancelled = false;
    for (const game of games) {
      source
        .load(game.id, ALL_DATES)
        .then((rows): CardState => ({ status: "ready", summary: summarizeGame(rows) }))
        .catch((error: unknown): CardState => ({
          status: "error",
          message: error instanceof DataLoadError ? error.message : "Could not read the data",
        }))
        .then((state) => {
          if (cancelled) return;
          setStates((current) => ({
            version,
            byGame: { ...(current.version === version ? current.byGame : {}), [game.id]: state },
          }));
        });
    }
    return () => {
      cancelled = true;
    };
  }, [games, source, version]);

  return states.version === version ? states.byGame : {};
}

function GameCard({ game, state }: { game: GameInfo; state: CardState }) {
  const { uploadCsv } = useDataSource();
  const { message } = App.useApp();
  const href = sectionHref(game.id, CAMPAIGN_CENTER_SLUG);
  const summary = state.status === "ready" ? state.summary : null;

  const upload = async (file: File) => {
    try {
      const rows = await uploadCsv(game.id, file);
      message.success(`${file.name}: ${rows.toLocaleString("en-US")} rows loaded for ${game.name}`);
    } catch (error) {
      message.error(error instanceof DataLoadError ? error.message : `${file.name} could not be read`);
    }
    return false;
  };

  return (
    <Card data-testid={`game-card-${game.id}`} hoverable>
      <Link href={href} style={{ display: "flex", gap: 12, alignItems: "center", color: "inherit" }}>
        <Avatar shape="square" size={56} style={{ background: "#1677ff", fontSize: 24, fontWeight: 600 }}>
          {game.name.charAt(0)}
        </Avatar>
        <div style={{ minWidth: 0 }}>
          <Typography.Title level={5} style={{ margin: 0 }}>{game.name}</Typography.Title>
          <Typography.Text type="secondary">{game.publisher}</Typography.Text>
          <div><Tag color="green" style={{ marginTop: 4 }}>{platformLabel(game.platform)}</Tag></div>
        </div>
      </Link>
      <Row gutter={16} style={{ marginTop: 16 }}>
        <Col span={12}>
          <Statistic title="Avg. Daily Cost" value={formatMetric(summary?.avgDailyCost ?? null, "usd") || "—"} loading={state.status === "loading"} />
        </Col>
        <Col span={12}>
          <Statistic title="Avg. Daily Rev" value={formatMetric(summary?.avgDailyRevenue ?? null, "usd") || "—"} loading={state.status === "loading"} />
        </Col>
      </Row>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12, gap: 8 }}>
        <Typography.Text type={state.status === "error" ? "warning" : "secondary"} style={{ fontSize: 12 }} data-testid="game-data-range">
          {state.status === "error" && state.message}
          {summary?.firstDate && summary.lastDate && `${isoDay(summary.firstDate)} → ${isoDay(summary.lastDate)}`}
          {summary && !summary.firstDate && "No rows in the data"}
        </Typography.Text>
        <Upload accept=".csv,text/csv" showUploadList={false} beforeUpload={upload}>
          <Button size="small" icon={<UploadOutlined />}>Load CSV</Button>
        </Upload>
      </div>
    </Card>
  );
}

export function AllApps({ games }: { games: readonly GameInfo[] }) {
  const states = useGameSummaries(games);
  return (
    <>
      <Typography.Title level={3} style={{ marginTop: 0 }}>All Apps</Typography.Title>
      <Row gutter={[16, 16]}>
        {games.map((game) => (
          <Col key={game.id} xs={24} md={12} xl={8} xxl={6}>
            <GameCard game={game} state={states[game.id] ?? { status: "loading" }} />
          </Col>
        ))}
      </Row>
    </>
  );
}
