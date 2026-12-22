"use client";

// Campaign Intel form (docs/SPEC.md "Form", reference/screenshots/01). Edits stay in a draft; Run Report sends it.
import { QuestionCircleOutlined } from "@ant-design/icons";
import { Alert, Button, Checkbox, DatePicker, Form, InputNumber, Select, Space, Tooltip } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useEffect, useMemo, useState } from "react";
import { TEMPLATES } from "@/config/templates";
import { defaultDateRange, type DataExtent } from "@/lib/data/data-extent";
import type { Yyyymmdd } from "@/lib/data/types";
import { toUtcIso } from "@/lib/data/yyyymmdd";
import { queryIssues, type ReportQuery } from "@/lib/url-state/codec";
import { DimensionFilterRow } from "./DimensionFilterRow";
import { MetricFilterRow } from "./MetricFilterRow";
import {
  EMPTY_DIMENSION_LINE,
  EMPTY_METRIC_LINE,
  draftFromQuery,
  insertAfter,
  queryFromDraft,
  removeAt,
  replaceAt,
  type ReportDraft,
} from "./report-draft";
import styles from "./campaign-center.module.css";

const DATE_HELP = "Ngày cài đặt (cohort) cho các chỉ số LTV / ROAS / RR; ngày phát sinh cho Cost, DAU, doanh thu ngày";
const STORE_FEE_HELP = "Phần store giữ lại, trừ vào mọi doanh thu IAP";
const NOT_SUPPORTED = "Chưa hỗ trợ trên UA Center";
const UNSUPPORTED_OPTIONS = ["Include k-factor", "Include Third-party Cost in ROAS", "Use Probabilistic On for Applovin"];
const STORE_FEE_STEP = 0.5;

const toDayjs = (date: Yyyymmdd): Dayjs => dayjs(toUtcIso(date).slice(0, 10));
const fromDayjs = (day: Dayjs): Yyyymmdd => Number(day.format("YYYYMMDD"));

function Help({ text }: { text: string }) {
  return (
    <Tooltip title={text}>
      <QuestionCircleOutlined className={styles.help} aria-label={text} />
    </Tooltip>
  );
}

interface Props {
  readonly query: ReportQuery | null;
  readonly extent: DataExtent | null;
  readonly running: boolean;
  readonly onRun: (query: ReportQuery) => void;
  /** Receives the query the form would run right now (null while the form is not valid), for Refresh. */
  readonly onDraft?: (query: ReportQuery | null) => void;
}

export function ReportForm({ query, extent, running, onRun, onDraft }: Props) {
  const [draft, setDraft] = useState<ReportDraft>(() => draftFromQuery(query, extent && defaultDateRange(extent)));
  const update = (patch: Partial<ReportDraft>) => setDraft((current) => ({ ...current, ...patch }));
  // A query the link cannot carry whole would be read back without its filters: it is refused, never trimmed.
  const { runnable, problems } = useMemo(() => {
    const asked = queryFromDraft(draft);
    const found = asked ? queryIssues(asked) : [];
    return { runnable: found.length === 0 ? asked : null, problems: found };
  }, [draft]);
  useEffect(() => onDraft?.(runnable));
  const outsideData = (day: Dayjs) => !extent || fromDayjs(day) < extent.first || fromDayjs(day) > extent.last;

  return (
    <Form className={styles.form} layout="horizontal" labelCol={{ flex: "180px" }} labelAlign="left" colon={false} component="div">
      <Form.Item label="Template">
        <Select
          aria-label="Template"
          className={styles.template}
          value={draft.templateId}
          options={TEMPLATES.map((t) => ({ value: t.id, label: t.name }))}
          onChange={(templateId) => update({ templateId })}
        />
      </Form.Item>
      <Form.Item label="Date Range">
        <Space size={16} wrap>
          <Space size={8}>
            <DatePicker.RangePicker
              aria-label="Date Range"
              format="YYYY-MM-DD"
              allowClear={false}
              disabledDate={outsideData}
              value={draft.from !== null && draft.to !== null ? [toDayjs(draft.from), toDayjs(draft.to)] : null}
              onChange={(days) => update({ from: days?.[0] ? fromDayjs(days[0]) : null, to: days?.[1] ? fromDayjs(days[1]) : null })}
            />
            <Help text={DATE_HELP} />
          </Space>
          {UNSUPPORTED_OPTIONS.map((label) => (
            <Tooltip key={label} title={NOT_SUPPORTED}>
              <Checkbox disabled>{label}</Checkbox>
            </Tooltip>
          ))}
          <Space size={8}>
            <span>Store fee</span>
            <InputNumber<number>
              aria-label="Store fee %"
              min={0}
              max={100}
              step={STORE_FEE_STEP}
              // Without a formatter the 0.5 step makes antd show "15.0"; show the number as typed.
              formatter={(value) => (value === undefined || value === null || `${value}` === "" ? "" : String(Number(value)))}
              suffix="%"
              style={{ width: 100 }}
              value={draft.storeFeePct}
              onChange={(fee) => update({ storeFeePct: fee ?? 0 })}
            />
            <Help text={STORE_FEE_HELP} />
          </Space>
        </Space>
      </Form.Item>
      <Form.Item label="Filters">
        <div className={styles.lines}>
          {draft.dimensionLines.map((line, index) => (
            <DimensionFilterRow
              key={`d${index}`}
              index={index}
              line={line}
              values={extent?.values ?? null}
              onChange={(next) => update({ dimensionLines: replaceAt(draft.dimensionLines, index, next) })}
              onRemove={() => update({ dimensionLines: removeAt(draft.dimensionLines, index, EMPTY_DIMENSION_LINE) })}
              onAdd={() => update({ dimensionLines: insertAfter(draft.dimensionLines, index, EMPTY_DIMENSION_LINE) })}
            />
          ))}
          {draft.metricLines.map((line, index) => (
            <MetricFilterRow
              key={`m${index}`}
              index={index}
              line={line}
              onChange={(next) => update({ metricLines: replaceAt(draft.metricLines, index, next) })}
              onRemove={() => update({ metricLines: removeAt(draft.metricLines, index, EMPTY_METRIC_LINE) })}
              onAdd={() => update({ metricLines: insertAfter(draft.metricLines, index, EMPTY_METRIC_LINE) })}
            />
          ))}
        </div>
      </Form.Item>
      {problems.length > 0 && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="This report cannot be run until the filters are shortened"
          description={<ul style={{ margin: 0, paddingInlineStart: 20 }}>{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>}
          data-testid="form-problems"
        />
      )}
      <Button type="primary" loading={running} disabled={!runnable || !extent} onClick={() => runnable && onRun(runnable)}>
        Run Report
      </Button>
    </Form>
  );
}
