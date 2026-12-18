"use client";

import type { CustomCellRendererProps } from "ag-grid-react";
import { useEffect, useState } from "react";
import type { SpikeLeaf } from "./spike-data";

const INDENT_PX = 14;

/** Group column cell: chevron only for groups that are not the lowest grouped level (leafGroup). */
export function SpikeGroupCell({ node }: CustomCellRendererProps<SpikeLeaf>) {
  const [isExpanded, setIsExpanded] = useState(node.expanded);

  useEffect(() => {
    const sync = () => setIsExpanded(node.expanded);
    node.addEventListener("expandedChanged", sync);
    return () => node.removeEventListener("expandedChanged", sync);
  }, [node]);

  if (node.rowPinned || node.level < 0) return <strong>Total</strong>;

  const canExpand = node.group === true && node.leafGroup !== true;
  return (
    <span style={{ display: "flex", alignItems: "center", gap: 4, paddingLeft: node.level * INDENT_PX }}>
      {canExpand ? (
        <button
          type="button"
          data-testid="group-chevron"
          aria-label={isExpanded ? "Collapse" : "Expand"}
          onClick={() => node.setExpanded(!isExpanded)}
          style={{ border: 0, background: "none", cursor: "pointer", width: 20 }}
        >
          {isExpanded ? "⌄" : "›"}
        </button>
      ) : (
        <span style={{ width: 20 }} />
      )}
      <span>{node.key}</span>
    </span>
  );
}
