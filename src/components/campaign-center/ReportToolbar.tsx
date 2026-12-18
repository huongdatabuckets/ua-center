"use client";

// Toolbar above the table (docs/SPEC.md "Thanh công cụ", reference/screenshots/02). Campaign and View apply at once.
// AI, Export CSV and Full screen are wired in step 7; until then they are shown disabled.
import { DownloadOutlined, FullscreenOutlined, ReloadOutlined } from "@ant-design/icons";
import { Button, Segmented, Tooltip, Typography } from "antd";
import { VIEW_GROUPS, VIEW_IDS, VIEW_LABELS, viewOfGroups, type ViewId } from "@/config/views";
import type { StatusFilter } from "@/lib/metrics/filters";
import type { ReportView } from "@/lib/url-state/codec";
import styles from "./campaign-center.module.css";

const STATUS_OPTIONS: readonly { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "running", label: "Running" },
  { value: "notRunning", label: "Not running" },
  { value: "unknown", label: "Unknown" },
];

const COMING_SOON = "Coming soon";
const NO_PRESET = "" as ViewId;

function SoonButton({ label, icon, text }: { label: string; icon?: React.ReactNode; text?: string }) {
  return (
    <Tooltip title={`${label} · ${COMING_SOON}`}>
      <span>
        <Button type="text" size="small" icon={icon} aria-label={label} disabled>
          {text}
        </Button>
      </span>
    </Tooltip>
  );
}

interface Props {
  readonly view: ReportView;
  readonly refreshing: boolean;
  readonly onViewChange: (view: ReportView) => void;
  readonly onRefresh: () => void;
}

export function ReportToolbar({ view, refreshing, onViewChange, onRefresh }: Props) {
  return (
    <div className={styles.toolbar} data-testid="report-toolbar">
      <div className={styles.toolbarGroup}>
        <Typography.Text>Campaign:</Typography.Text>
        <Segmented<StatusFilter>
          size="small"
          aria-label="Campaign status"
          value={view.status}
          options={[...STATUS_OPTIONS]}
          onChange={(status) => onViewChange({ ...view, status })}
        />
      </div>
      <div className={styles.toolbarGroup}>
        <Typography.Text>View:</Typography.Text>
        <Segmented<ViewId>
          size="small"
          aria-label="View"
          // Groups set by hand in the Columns panel match no preset: then no item is selected.
          value={viewOfGroups(view.groups) ?? NO_PRESET}
          options={VIEW_IDS.map((id) => ({ value: id, label: VIEW_LABELS[id] }))}
          onChange={(next) => onViewChange({ ...view, groups: VIEW_GROUPS[next] })}
        />
        <SoonButton label="AI" text="✦ AI" />
        <SoonButton label="Export CSV" icon={<DownloadOutlined />} />
        <Tooltip title="Refresh">
          <Button type="text" size="small" icon={<ReloadOutlined />} aria-label="Refresh" loading={refreshing} onClick={onRefresh} />
        </Tooltip>
        <SoonButton label="Full screen" icon={<FullscreenOutlined />} />
      </div>
    </div>
  );
}
