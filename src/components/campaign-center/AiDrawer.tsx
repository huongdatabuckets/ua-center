"use client";

// AI Chat panel (reference/screenshots/15). Phase 1 shows the frame only: the input is locked until the
// Phase 2 chat, which will talk to Claude about the numbers on screen (docs/SPEC.md "Không làm ở Phase 1").
import { ArrowUpOutlined } from "@ant-design/icons";
import { Button, Drawer, Empty, Input, Select, Space, Typography } from "antd";
import { useEffect } from "react";
import styles from "./campaign-center.module.css";

const WIDTH = 380;
const LANGUAGES = [{ value: "en", label: "English" }];
const SIDE_PANEL_VAR = "--ua-side-panel-width";

/** While open, the app shell leaves room on the right (reference 15: the page narrows, nothing is covered). */
function useReserveRightSpace(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.style.setProperty(SIDE_PANEL_VAR, `${WIDTH}px`);
    return () => {
      root.style.removeProperty(SIDE_PANEL_VAR);
    };
  }, [open]);
}

export function AiDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  useReserveRightSpace(open);
  return (
    <Drawer
      open={open}
      onClose={onClose}
      placement="right"
      width={WIDTH}
      mask={false}
      closable={{ placement: "end" }}
      title={
        <Space>
          <span>✦ AI Chat</span>
          <Select size="small" value="en" options={LANGUAGES} style={{ width: 120 }} disabled aria-label="Answer language" />
        </Space>
      }
      footer={
        <div className={styles.aiInput}>
          <Input placeholder="Ask me anything about your data" disabled aria-label="Ask AI" />
          <Button type="primary" shape="circle" icon={<ArrowUpOutlined />} disabled aria-label="Send" />
        </div>
      }
      data-testid="ai-drawer"
    >
      <Empty
        image={Empty.PRESENTED_IMAGE_SIMPLE}
        description={
          <Typography.Text type="secondary">
            AI Chat is coming soon to UA Center. It will answer questions about the report on screen.
          </Typography.Text>
        }
      />
    </Drawer>
  );
}
