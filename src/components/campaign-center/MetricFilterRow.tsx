"use client";

import { MinusOutlined, PlusOutlined } from "@ant-design/icons";
import { Button, InputNumber, Select, Space } from "antd";
import { AVAILABLE_METRICS } from "@/config/metrics";
import type { MetricLine } from "./report-draft";
import styles from "./campaign-center.module.css";

const METRIC_OPTIONS = AVAILABLE_METRICS.map((m) => ({ value: m.id, label: m.prefix ? `${m.prefix} ${m.name}` : m.name }));

interface Props {
  readonly line: MetricLine;
  readonly index: number;
  readonly onChange: (line: MetricLine) => void;
  readonly onRemove: () => void;
  readonly onAdd: () => void;
}

export function MetricFilterRow({ line, index, onChange, onRemove, onAdd }: Props) {
  return (
    <div className={styles.line} data-testid={`metric-filter-${index}`}>
      <Select<string>
        aria-label="Metric"
        placeholder="Select a metric"
        style={{ width: 180 }}
        showSearch
        optionFilterProp="label"
        popupMatchSelectWidth={240}
        value={line.metricId ?? undefined}
        options={METRIC_OPTIONS}
        onChange={(metricId) => onChange({ ...line, metricId })}
      />
      <Select aria-label="Metric operator" style={{ width: 110 }} value="between" options={[{ value: "between", label: "between" }]} />
      <Space.Compact>
        <InputNumber<number>
          aria-label="Min"
          placeholder="Min"
          style={{ width: 130 }}
          value={line.min}
          onChange={(min) => onChange({ ...line, min: min ?? null })}
        />
        <Button disabled tabIndex={-1} style={{ pointerEvents: "none" }}>~</Button>
        <InputNumber<number>
          aria-label="Max"
          placeholder="Max"
          style={{ width: 130 }}
          value={line.max}
          onChange={(max) => onChange({ ...line, max: max ?? null })}
        />
      </Space.Compact>
      <Button shape="circle" size="small" icon={<MinusOutlined />} aria-label="Remove metric filter" onClick={onRemove} style={{ marginLeft: 8 }} />
      <Button shape="circle" size="small" icon={<PlusOutlined />} aria-label="Add metric filter" onClick={onAdd} />
    </div>
  );
}
