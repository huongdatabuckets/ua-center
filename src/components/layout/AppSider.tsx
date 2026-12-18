"use client";

import {
  AndroidFilled,
  AppstoreOutlined,
  ArrowLeftOutlined,
  BulbOutlined,
  CopyrightOutlined,
  DashboardOutlined,
  DeploymentUnitOutlined,
  ExperimentOutlined,
  FundOutlined,
  LineChartOutlined,
  LinkOutlined,
  MobileOutlined,
  NotificationOutlined,
  QuestionCircleOutlined,
  RightOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import { Avatar, Layout, Menu } from "antd";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { platformLabel, storeUrl } from "@/config/games";
import { SECTIONS, sectionHref } from "@/config/sections";
import type { GameInfo } from "@/lib/data/types";
import { LogoMark } from "./Logo";
import styles from "./layout.module.css";

export const SIDER_WIDTH = 210;
export const SIDER_COLLAPSED_WIDTH = 80;
const COPYRIGHT_YEAR = 2026;

const SECTION_ICONS: Readonly<Record<string, ReactNode>> = {
  overview: <MobileOutlined />,
  "custom-dashboard": <DashboardOutlined />,
  "campaign-center": <NotificationOutlined />,
  "creative-center": <BulbOutlined />,
  "site-id-center": <AppstoreOutlined />,
  "custom-report": <LineChartOutlined />,
  cohort: <DeploymentUnitOutlined />,
  "release-intel": <FundOutlined />,
  prediction: <ExperimentOutlined />,
  settings: <SettingOutlined />,
};

function GameBlock({ game, collapsed }: { game: GameInfo; collapsed: boolean }) {
  const store = storeUrl(game);
  return (
    <div className={styles.game} data-testid="sider-game">
      <span className={styles.gameIcon} title={`${game.name} · ${platformLabel(game.platform)}`}>
        <Avatar shape="square" size={44} style={{ background: "#1677ff", fontWeight: 600 }}>
          {game.name.charAt(0)}
        </Avatar>
        {game.platform.toLowerCase() === "android" && (
          <span className={styles.platformBadge} aria-label="Android">
            <AndroidFilled />
          </span>
        )}
      </span>
      {!collapsed && <span className={styles.gameName}>{game.name}</span>}
      {!collapsed && store && (
        <a className={styles.storeLink} href={store} target="_blank" rel="noopener noreferrer" aria-label="Open store page">
          <LinkOutlined />
        </a>
      )}
    </div>
  );
}

export function AppSider({ game, orgName, collapsed }: { game?: GameInfo; orgName: string; collapsed: boolean }) {
  const pathname = usePathname();
  const selected = game ? SECTIONS.find((s) => pathname.startsWith(sectionHref(game.id, s.slug)))?.slug : undefined;

  return (
    <Layout.Sider
      className={styles.sider}
      width={SIDER_WIDTH}
      collapsedWidth={SIDER_COLLAPSED_WIDTH}
      collapsed={collapsed}
      trigger={null}
      data-testid="app-sider"
    >
      <div className={styles.siderInner}>
        <div className={styles.logo}>
          <LogoMark />
          {!collapsed && <span>{orgName}</span>}
        </div>
        <div className={styles.divider} />
        <Link href="/" className={styles.allApps}>
          <ArrowLeftOutlined />
          {!collapsed && <span>All Apps</span>}
        </Link>
        <div className={styles.divider} />
        {game && <GameBlock game={game} collapsed={collapsed} />}
        <Menu
          className={styles.menu}
          theme="dark"
          mode="inline"
          inlineCollapsed={collapsed}
          selectedKeys={selected ? [selected] : []}
          items={
            game
              ? SECTIONS.map((s) => ({
                  key: s.slug,
                  icon: SECTION_ICONS[s.slug],
                  label: <Link href={sectionHref(game.id, s.slug)}>{s.label}</Link>,
                }))
              : []
          }
        />
        <div className={styles.siderFooter}>
          <Menu
            theme="dark"
            mode="inline"
            inlineCollapsed={collapsed}
            selectable={false}
            items={[{ key: "help", icon: <QuestionCircleOutlined />, label: <span>Help <RightOutlined style={{ fontSize: 10, float: "right", marginTop: 15 }} /></span> }]}
          />
          <div className={styles.copyright}>
            <CopyrightOutlined />
            {!collapsed && <span>UA Center {COPYRIGHT_YEAR}</span>}
          </div>
        </div>
      </div>
    </Layout.Sider>
  );
}
