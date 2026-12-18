"use client";

// App frame (docs/SPEC.md "Khung app"): fixed dark sider, white header, content, footer.
import { Layout, Typography } from "antd";
import { useState, type ReactNode } from "react";
import type { GameInfo } from "@/lib/data/types";
import { AppHeader } from "./AppHeader";
import { AppSider, SIDER_COLLAPSED_WIDTH, SIDER_WIDTH } from "./AppSider";
import styles from "./layout.module.css";

export function AppShell({ game, orgName, children }: { game?: GameInfo; orgName: string; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  return (
    <Layout hasSider style={{ minHeight: "100vh" }}>
      <AppSider game={game} orgName={orgName} collapsed={collapsed} />
      {/* --ua-side-panel-width: set by a right-hand panel (AI Chat) so the page narrows instead of being covered. */}
      <Layout
        style={{
          marginInlineStart: collapsed ? SIDER_COLLAPSED_WIDTH : SIDER_WIDTH,
          marginInlineEnd: "var(--ua-side-panel-width, 0px)",
          transition: "margin 0.2s",
        }}
      >
        <AppHeader collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
        <Layout.Content className={styles.content}>{children}</Layout.Content>
        <Layout.Footer className={styles.footer}>
          <Typography.Text type="secondary">UA Center · Campaign numbers from Databuckets · Dates in UTC, money in USD</Typography.Text>
        </Layout.Footer>
      </Layout>
    </Layout>
  );
}
