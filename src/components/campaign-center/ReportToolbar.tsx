"use client";

// Toolbar above the table (docs/SPEC.md "Thanh công cụ", reference/screenshots/02). Campaign and View apply at once.
import { DownloadOutlined, FullscreenExitOutlined, FullscreenOutlined, ReloadOutlined } from "@ant-design/icons";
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

const NO_PRESET = "" as ViewId;

interface Props {
  readonly view: ReportView;
  readonly refreshing: boolean;
  readonly canExport: boolean;
  readonly isFullscreen: boolean;
  readonly onViewChange: (view: ReportView) => void;
  readonly onRefresh: () => void;
  readonly onExport: () => void;
  readonly onOpenAi: () => void;
  readonly onToggleFullscreen: () => void;
}

function IconButton({ label, icon, onClick, disabled, loading }: { label: string; icon: React.ReactNode; onClick: () => void; disabled?: boolean; loading?: boolean }) {
  return (
    <Tooltip title={label}>
      <Button type="text" size="small" icon={icon} aria-label={label} onClick={onClick} disabled={disabled} loading={loading} />
    </Tooltip>
  );
}

export function ReportToolbar(props: Props) {
  const { view, refreshing, canExport, isFullscreen, onViewChange, onRefresh, onExport, onOpenAi, onToggleFullscreen } = props;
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
        <Tooltip title="AI Chat">
          <Button type="text" size="small" aria-label="AI" onClick={onOpenAi}>
            ✦ AI
          </Button>
        </Tooltip>
        <IconButton label="Export CSV" icon={<DownloadOutlined />} onClick={onExport} disabled={!canExport} />
        <IconButton label="Refresh" icon={<ReloadOutlined />} onClick={onRefresh} loading={refreshing} />
        <IconButton
          label={isFullscreen ? "Zoom out" : "Full screen"}
          icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
          onClick={onToggleFullscreen}
        />
      </div>
    </div>
  );
}
