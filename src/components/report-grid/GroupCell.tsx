"use client";

// Grouping column cell (reference/COSTCENTER-UI.md "Ô ở cột nhóm theo cấp"): chevron, then a label per level.
import { CopyOutlined, DownOutlined, RightOutlined } from "@ant-design/icons";
import { App } from "antd";
import type { CustomCellRendererProps } from "ag-grid-react";
import { useEffect, useState, type MouseEvent } from "react";
import type { LeafRow } from "@/lib/data/types";
import type { GroupDimension } from "@/lib/metrics/aggregate";
import { campaignKey, type CampaignStatus } from "@/lib/metrics/campaign-status";
import { campaignLabel, countryLabel, dateLabel, networkInfo } from "@/lib/metrics/dimension-labels";
import styles from "./report-grid.module.css";

const INDENT_PX = 14;
const STATUS_COLORS: Readonly<Partial<Record<CampaignStatus, string>>> = { running: "#52c41a", notRunning: "#bfbfbf" };
const STATUS_TITLES: Readonly<Record<CampaignStatus, string>> = { running: "Running", notRunning: "Not running", unknown: "Unknown" };

export interface GroupCellParams {
  readonly statuses: ReadonlyMap<string, CampaignStatus>;
}

function NetworkIcon({ raw }: { raw: string }) {
  const { label, color } = networkInfo(raw);
  return (
    <span className={styles.networkIcon} style={{ background: color }} aria-hidden="true">
      {label.charAt(0).toUpperCase()}
    </span>
  );
}

function CampaignLabel({ network, campaign, status }: { network: string; campaign: string; status: CampaignStatus | undefined }) {
  const { message } = App.useApp();
  const copy = (event: MouseEvent) => {
    event.stopPropagation();
    navigator.clipboard.writeText(campaign).then(
      () => message.success("Copied"),
      () => message.error("Could not copy the campaign name"),
    );
  };
  const dotColor = status && STATUS_COLORS[status];
  return (
    <>
      <span className={`${styles.label} ${styles.campaign}`} title={campaign}>{campaignLabel(network, campaign)}</span>
      {dotColor && <span className={styles.statusDot} style={{ background: dotColor }} title={STATUS_TITLES[status!]} data-status={status} />}
      <button type="button" className={styles.copy} onClick={copy} aria-label="Copy campaign name">
        <CopyOutlined />
      </button>
    </>
  );
}

function LevelLabel({ field, value, network, statuses }: { field: GroupDimension; value: string; network: string; statuses: GroupCellParams["statuses"] }) {
  switch (field) {
    case "network":
      return (
        <>
          <span className={styles.label}>{networkInfo(value).label}</span>
          <NetworkIcon raw={value} />
        </>
      );
    case "campaign":
      return <CampaignLabel network={network} campaign={value} status={statuses.get(campaignKey(network, value))} />;
    case "country": {
      const { flag, label } = countryLabel(value);
      return <span className={styles.label}>{flag ? `${flag} ${label}` : label}</span>;
    }
    case "date":
      return <span className={styles.label}>{dateLabel(Number(value))}</span>;
  }
}

export function GroupCell({ node, statuses }: CustomCellRendererProps<LeafRow> & GroupCellParams) {
  const [isExpanded, setIsExpanded] = useState(node.expanded);

  useEffect(() => {
    const sync = () => setIsExpanded(node.expanded);
    node.addEventListener("expandedChanged", sync);
    return () => node.removeEventListener("expandedChanged", sync);
  }, [node]);

  if (node.rowPinned || node.level < 0) return <strong>Total</strong>;
  if (!node.group) return null;

  const canExpand = node.leafGroup !== true;
  const network = node.allLeafChildren?.[0]?.data?.network ?? "";
  return (
    <span className={styles.groupCell} style={{ paddingLeft: node.level * INDENT_PX }}>
      {canExpand ? (
        <button
          type="button"
          className={styles.chevron}
          data-testid="group-chevron"
          aria-label={isExpanded ? "Collapse" : "Expand"}
          onClick={() => node.setExpanded(!isExpanded)}
        >
          {isExpanded ? <DownOutlined /> : <RightOutlined />}
        </button>
      ) : (
        <span className={styles.chevronSpace} />
      )}
      <LevelLabel field={node.field as GroupDimension} value={String(node.key ?? "")} network={network} statuses={statuses} />
    </span>
  );
}
