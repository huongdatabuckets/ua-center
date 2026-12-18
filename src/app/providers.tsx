"use client";

import "@ant-design/v5-patch-for-react-19";
import { ConfigProvider } from "antd";
import type { ReactNode } from "react";

/** Client-side providers. Step 4 adds the light / dark switch here. */
export function Providers({ children }: { children: ReactNode }) {
  return <ConfigProvider theme={{ token: { colorPrimary: "#1677ff", borderRadius: 6 } }}>{children}</ConfigProvider>;
}
