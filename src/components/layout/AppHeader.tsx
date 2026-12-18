"use client";

import { BellOutlined, MenuFoldOutlined, MenuUnfoldOutlined, MoonOutlined, SunOutlined, UserOutlined } from "@ant-design/icons";
import { Avatar, Button, Layout, Space, Typography } from "antd";
import { useThemeMode } from "./theme-mode";
import styles from "./layout.module.css";

/** Phase 1 has no sign-in; the header shows a neutral team label. */
const USER_LABEL = "UA Team";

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
        <Space size={8}>
          <Avatar size={28} icon={<UserOutlined />} style={{ background: "#69b1ff" }} />
          <Typography.Text>{USER_LABEL}</Typography.Text>
        </Space>
      </div>
    </Layout.Header>
  );
}
