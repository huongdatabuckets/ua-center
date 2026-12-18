"use client";

import { MinusOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, Select } from "antd";
import type { DimensionColumn } from "@/lib/data/columns";
import { countryLabel, networkInfo } from "@/lib/metrics/dimension-labels";
import type { DimensionLine } from "./report-draft";
import styles from "./campaign-center.module.css";

export const DIMENSION_LABELS: Readonly<Record<DimensionColumn, string>> = {
  network: "Ad Network",
  country: "Country",
  campaign: "Campaign",
};

/** Order in the "Select a dimension" list, as on Cost Center. */
const DIMENSION_ORDER: readonly DimensionColumn[] = ["network", "country", "campaign"];

function valueLabel(dimension: DimensionColumn, raw: string): string {
  if (dimension === "network") return networkInfo(raw).label;
  if (dimension === "country") {
    const { flag, label } = countryLabel(raw);
    return `${flag} ${label}`;
  }
  return raw;
}

interface Props {
  readonly line: DimensionLine;
  readonly index: number;
  readonly values: Readonly<Record<DimensionColumn, readonly string[]>> | null;
  readonly onChange: (line: DimensionLine) => void;
  readonly onRemove: () => void;
  readonly onAdd: () => void;
}

export function DimensionFilterRow({ line, index, values, onChange, onRemove, onAdd }: Props) {
  const options = line.dimension && values ? values[line.dimension].map((v) => ({ value: v, label: valueLabel(line.dimension!, v) })) : [];
  return (
    <div className={styles.line} data-testid={`dimension-filter-${index}`}>
      <Select<DimensionColumn>
        aria-label="Dimension"
        placeholder="Select a dimension"
        style={{ width: 180 }}
        value={line.dimension ?? undefined}
        options={DIMENSION_ORDER.map((d) => ({ value: d, label: DIMENSION_LABELS[d] }))}
        onChange={(dimension) => onChange({ ...line, dimension, values: [] })}
      />
      <Select
        aria-label="Operator"
        style={{ width: 110 }}
        value={line.op}
        options={[
          { value: "equals", label: "equals" },
          { value: "notEqual", label: "not equal" },
        ]}
        onChange={(op) => onChange({ ...line, op })}
      />
      <Select
        aria-label="Filter values"
        mode="multiple"
        placeholder="Enter filters"
        style={{ width: 300 }}
        maxTagCount="responsive"
        disabled={!line.dimension}
        value={[...line.values]}
        options={options}
        optionFilterProp="label"
        onChange={(next: string[]) => onChange({ ...line, values: next })}
      />
      <Button shape="circle" size="small" icon={<MinusOutlined />} aria-label="Remove dimension filter" onClick={onRemove} style={{ marginLeft: 8 }} />
      <Button shape="circle" size="small" icon={<PlusOutlined />} aria-label="Add dimension filter" onClick={onAdd} />
    </div>
  );
}
