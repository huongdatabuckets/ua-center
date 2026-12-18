"use client";

import "@ant-design/v5-patch-for-react-19";
import { App as AntApp, ConfigProvider, theme } from "antd";
import type { ReactNode } from "react";
import { DataProvider } from "@/components/data/DataProvider";
import { useThemeMode } from "@/components/layout/theme-mode";

/** Sizes measured on Cost Center (reference/COSTCENTER-UI.md "Token giao diện"). */
const SIDER_BG = "#001529";

export function Providers({ children, live }: { children: ReactNode; live: boolean }) {
  const { mode } = useThemeMode();
  return (
    <ConfigProvider
      theme={{
        algorithm: mode === "dark" ? theme.darkAlgorithm : theme.defaultAlgorithm,
        token: { colorPrimary: "#1677ff", borderRadius: 6 },
        components: {
          Layout: { siderBg: SIDER_BG, headerHeight: 64, headerPadding: "0 24px", ...(mode === "light" ? { headerBg: "#ffffff", bodyBg: "#f5f5f5" } : {}) },
          Menu: { darkItemBg: SIDER_BG, darkItemSelectedBg: "#1677ff", itemBorderRadius: 8, itemHeight: 40 },
        },
      }}
    >
      <AntApp>
        <DataProvider live={live}>{children}</DataProvider>
      </AntApp>
    </ConfigProvider>
  );
}
