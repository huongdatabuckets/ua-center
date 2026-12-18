// Report state in the URL, like Cost Center (`dimensionsFilters=<base64 JSON>&dateRange=...`), so a copied link
// opens the same screen. URLs are untrusted input: every field is checked, and a bad field falls back to its
// default with an issue the page shows. Defaults are left out of the URL to keep links short.
import { DIMENSION_COLUMNS, type DimensionColumn } from "@/lib/data/columns";
import type { Yyyymmdd } from "@/lib/data/types";
import { daysBetween, parseYyyymmdd, toUtcIso } from "@/lib/data/yyyymmdd";
import { METRIC_BY_ID } from "@/config/metrics";
import { DEFAULT_TEMPLATE, TEMPLATES } from "@/config/templates";
import { VIEW_IDS, type ViewId } from "@/config/views";
import type { DimensionFilter, MetricFilter, StatusFilter } from "@/lib/metrics/filters";

/** What "Run Report" computes. Changing it needs another Run. */
export interface ReportQuery {
  readonly templateId: string;
  readonly from: Yyyymmdd;
  readonly to: Yyyymmdd;
  readonly storeFeePct: number;
  readonly dimensionFilters: readonly DimensionFilter[];
  readonly metricFilters: readonly MetricFilter[];
}

/** Toolbar choices: they apply at once, without Run. */
export interface ReportView {
  readonly status: StatusFilter;
  readonly view: ViewId;
}

export interface DecodedReportState {
  readonly query: ReportQuery | null;
  readonly view: ReportView;
  /** One line per ignored URL param, "param: reason". */
  readonly issues: readonly string[];
}

export const DEFAULT_VIEW: ReportView = { status: "all", view: "default" };

const PARAM = {
  template: "template",
  dateRange: "dateRange",
  storeFee: "storeFee",
  dimensionFilters: "dimensionsFilters",
  metricFilters: "metricsFilters",
  status: "campaign",
  view: "view",
} as const;

const STATUSES: readonly StatusFilter[] = ["all", "running", "notRunning", "unknown"];
/** Same limits as /api/report (src/lib/data/report-api.ts). */
const MAX_RANGE_DAYS = 366;
const MAX_FILTER_VALUES = 200;
const MAX_FILTER_VALUE_LENGTH = 256;
const MAX_FILTER_LINES = 20;
const MAX_STORE_FEE_PCT = 100;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function encodeBase64Json(value: unknown): string {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Reads base64url or standard base64 JSON; throws when the text is not that. */
export function decodeBase64Json(text: string): unknown {
  const standard = text.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(standard.padEnd(Math.ceil(standard.length / 4) * 4, "="));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}

const isoDay = (date: Yyyymmdd) => toUtcIso(date).slice(0, 10);

function parseIsoDay(value: unknown): Yyyymmdd | null {
  const match = typeof value === "string" ? ISO_DATE_PATTERN.exec(value) : null;
  return match ? parseYyyymmdd(`${match[1]}${match[2]}${match[3]}`) : null;
}

class InvalidParam extends Error {}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function readList(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new InvalidParam("must be a list");
  if (value.length > MAX_FILTER_LINES) throw new InvalidParam(`at most ${MAX_FILTER_LINES} lines`);
  return value;
}

function readDateRange(value: unknown): { from: Yyyymmdd; to: Yyyymmdd } {
  const range = isRecord(value) ? value : {};
  const from = parseIsoDay(range.from);
  const to = parseIsoDay(range.to);
  if (from === null || to === null) throw new InvalidParam("needs from and to as yyyy-mm-dd");
  if (from > to) throw new InvalidParam(`from ${isoDay(from)} is after to ${isoDay(to)}`);
  if (daysBetween(from, to) >= MAX_RANGE_DAYS) throw new InvalidParam(`range must be under ${MAX_RANGE_DAYS} days`);
  return { from, to };
}

function readDimensionFilter(value: unknown): DimensionFilter {
  if (!isRecord(value)) throw new InvalidParam("each line must be an object");
  const { dimension, op, values } = value;
  if (!DIMENSION_COLUMNS.includes(dimension as DimensionColumn)) throw new InvalidParam(`unknown dimension "${String(dimension)}"`);
  if (op !== "equals" && op !== "notEqual") throw new InvalidParam(`unknown operator "${String(op)}"`);
  if (!Array.isArray(values) || !values.every((v) => typeof v === "string")) throw new InvalidParam("values must be text");
  if (values.length > MAX_FILTER_VALUES) throw new InvalidParam(`at most ${MAX_FILTER_VALUES} values`);
  if (values.some((v: string) => v.length > MAX_FILTER_VALUE_LENGTH)) {
    throw new InvalidParam(`values must be at most ${MAX_FILTER_VALUE_LENGTH} characters`);
  }
  return { dimension: dimension as DimensionColumn, op, values: [...(values as string[])] };
}

function readBound(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new InvalidParam("min and max must be numbers");
  return value;
}

function readMetricFilter(value: unknown): MetricFilter {
  if (!isRecord(value)) throw new InvalidParam("each line must be an object");
  const metric = typeof value.metricId === "string" ? METRIC_BY_ID.get(value.metricId) : undefined;
  if (!metric?.available) throw new InvalidParam(`unknown metric "${String(value.metricId)}"`);
  return { metricId: metric.id, min: readBound(value.min), max: readBound(value.max) };
}

function readStoreFee(text: string): number {
  const fee = Number(text);
  if (text.trim() === "" || !Number.isFinite(fee) || fee < 0 || fee > MAX_STORE_FEE_PCT) {
    throw new InvalidParam(`must be a number from 0 to ${MAX_STORE_FEE_PCT}`);
  }
  return fee;
}

function readOneOf<T extends string>(text: string, allowed: readonly T[]): T {
  if (!allowed.includes(text as T)) throw new InvalidParam(`must be one of ${allowed.join(", ")}`);
  return text as T;
}

export function decodeReportState(params: URLSearchParams): DecodedReportState {
  const issues: string[] = [];
  /** Reads one param; a missing param gives the fallback, a bad one gives the fallback plus an issue. */
  const read = <T>(name: string, parse: (text: string) => T, fallback: T): T => {
    const text = params.get(name);
    if (text === null) return fallback;
    try {
      return parse(text);
    } catch (error) {
      issues.push(`${name}: ${error instanceof InvalidParam ? error.message : "could not be read"}`);
      return fallback;
    }
  };

  const range = read(PARAM.dateRange, (text) => readDateRange(decodeBase64Json(text)), null);
  const templateId = read(PARAM.template, (text) => readOneOf(text, TEMPLATES.map((t) => t.id)), DEFAULT_TEMPLATE.id);
  const storeFeePct = read(PARAM.storeFee, readStoreFee, 0);
  const dimensionFilters = read(PARAM.dimensionFilters, (text) => readList(decodeBase64Json(text)).map(readDimensionFilter), []);
  const metricFilters = read(PARAM.metricFilters, (text) => readList(decodeBase64Json(text)).map(readMetricFilter), []);
  const view: ReportView = {
    status: read(PARAM.status, (text) => readOneOf(text, STATUSES), DEFAULT_VIEW.status),
    view: read(PARAM.view, (text) => readOneOf(text, VIEW_IDS), DEFAULT_VIEW.view),
  };

  const query = range && { templateId, ...range, storeFeePct, dimensionFilters, metricFilters };
  return { query, view, issues };
}

/** Returns new params: `base` with every report param replaced by the given state. */
export function encodeReportState(query: ReportQuery | null, view: ReportView, base = new URLSearchParams()): URLSearchParams {
  const params = new URLSearchParams(base);
  Object.values(PARAM).forEach((name) => params.delete(name));
  const set = (name: string, value: string, isDefault: boolean) => {
    if (!isDefault) params.set(name, value);
  };

  if (query) {
    set(PARAM.template, query.templateId, query.templateId === DEFAULT_TEMPLATE.id);
    params.set(PARAM.dateRange, encodeBase64Json({ from: isoDay(query.from), to: isoDay(query.to) }));
    set(PARAM.storeFee, String(query.storeFeePct), query.storeFeePct === 0);
    set(PARAM.dimensionFilters, encodeBase64Json(query.dimensionFilters), query.dimensionFilters.length === 0);
    set(PARAM.metricFilters, encodeBase64Json(query.metricFilters), query.metricFilters.length === 0);
  }
  set(PARAM.status, view.status, view.status === DEFAULT_VIEW.status);
  set(PARAM.view, view.view, view.view === DEFAULT_VIEW.view);
  return params;
}
