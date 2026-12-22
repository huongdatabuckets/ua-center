"use client";

import { BellOutlined, MenuFoldOutlined, MenuUnfoldOutlined, MoonOutlined, SunOutlined } from "@ant-design/icons";
import { Button, Layout } from "antd";
import { UserMenu } from "@/components/auth/UserMenu";
import { useThemeMode } from "./theme-mode";
import styles from "./layout.module.css";

export function AppHeader({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { mode, toggle } = useThemeMode();
  return (
    <Layout.Header className={styles.header}>
      <Button
        type="text"
        icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
        onClick={onToggle}
        aria-label={collapsed ? "Expand menu" : "Collapse menu"}
        style={{ fontSize: 18 }}
      />
      <div className={styles.headerRight}>
        <Button
          type="text"
          icon={mode === "dark" ? <SunOutlined /> : <MoonOutlined />}
          onClick={toggle}
          aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        />
        <Button type="text" icon={<BellOutlined />} aria-label="Notifications" />
        <UserMenu />
      </div>
    </Layout.Header>
  );
}
