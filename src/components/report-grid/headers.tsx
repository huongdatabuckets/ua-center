"use client";

// Header contents. They are "inner" headers: AG Grid keeps drawing the sort arrow, sort order, filter and menu.
import { NodeExpandOutlined, QuestionCircleOutlined } from "@ant-design/icons";
import { Tooltip } from "antd";
import type { GridApi } from "ag-grid-community";
import type { CustomInnerHeaderProps } from "ag-grid-react";
import type { MouseEvent } from "react";
import styles from "./report-grid.module.css";

const stop = (event: MouseEvent) => event.stopPropagation();

export interface MetricHeaderParams {
  readonly prefix?: string;
  readonly name: string;
  readonly help: string;
}

/** Two lines like Cost Center: grey italic prefix ("Attributed"), then the name with a ? that explains it. */
export function MetricHeader({ prefix, name, help }: CustomInnerHeaderProps & MetricHeaderParams) {
  return (
    <span className={styles.headerText}>
      {prefix && <span className={styles.prefix}>{prefix}</span>}
      <span className={styles.name}>
        {name}
        <Tooltip title={help}>
          <QuestionCircleOutlined className={styles.help} onClick={stop} aria-label={help} />
        </Tooltip>
      </span>
    </span>
  );
}

/** Cost Center "Expand all visible groups": open one more level for the groups shown on the current page. */
export function expandVisibleGroups(api: GridApi): void {
  const last = api.getLastDisplayedRowIndex();
  for (let i = api.getFirstDisplayedRowIndex(); i <= last; i++) {
    const node = api.getDisplayedRowAtIndex(i);
    if (node?.group && !node.leafGroup && !node.expanded) node.expanded = true;
  }
  api.onGroupExpandedOrCollapsed();
}

export function GroupHeader({ displayName, api }: CustomInnerHeaderProps) {
  return (
    <span className={styles.header}>
      <span className={styles.headerText}>{displayName}</span>
      <Tooltip title="Expand all visible groups">
        <button
          type="button"
          className={styles.expandAll}
          aria-label="Expand all visible groups"
          onClick={(event) => {
            stop(event);
            expandVisibleGroups(api);
          }}
        >
          <NodeExpandOutlined />
        </button>
      </Tooltip>
    </span>
  );
}
