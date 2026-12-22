// Report state in the URL, like Cost Center (`dimensionsFilters=<base64 JSON>&dateRange=...`), so a copied link
// opens the same screen. URLs are untrusted input: every field is checked, and a bad field falls back to its
// default with an issue the page shows. Defaults are left out of the URL to keep links short.
import { DIMENSION_COLUMNS, type DimensionColumn } from "@/lib/data/columns";
import type { Yyyymmdd } from "@/lib/data/types";
import { daysBetween, parseYyyymmdd, toUtcIso } from "@/lib/data/yyyymmdd";
import { METRIC_BY_ID } from "@/config/metrics";
import { DEFAULT_TEMPLATE, TEMPLATES } from "@/config/templates";
import { GROUP_DIMENSIONS, VIEW_GROUPS, VIEW_IDS, viewOfGroups } from "@/config/views";
import type { GroupDimension } from "@/lib/metrics/aggregate";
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

/** Sort of one column; "group" is the grouping column. */
export interface SortItem {
  readonly colId: string;
  readonly dir: "asc" | "desc";
}

/** Toolbar and table choices: they apply at once, without Run. */
export interface ReportView {
  readonly status: StatusFilter;
  /** Row groups, top level first. The View preset is whichever one matches (viewOfGroups). */
  readonly groups: readonly GroupDimension[];
  /** Shown metric columns in order; null = the template's columns. */
  readonly columns: readonly string[] | null;
  readonly sort: readonly SortItem[];
}

export interface DecodedReportState {
  readonly query: ReportQuery | null;
  readonly view: ReportView;
  /** One line per ignored URL param, "param: reason". */
  readonly issues: readonly string[];
}

export const GROUP_SORT_ID = "group";
export const DEFAULT_SORT: readonly SortItem[] = [{ colId: "spend", dir: "desc" }];
export const DEFAULT_VIEW: ReportView = { status: "all", groups: VIEW_GROUPS.default, columns: null, sort: DEFAULT_SORT };

const PARAM = {
  template: "template",
  dateRange: "dateRange",
  storeFee: "storeFee",
  dimensionFilters: "dimensionsFilters",
  metricFilters: "metricsFilters",
  status: "campaign",
  view: "view",
  groups: "groupBy",
  columns: "columns",
  sort: "sort",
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
/** Far above any real filter list; refuses absurd links before decoding them. */
const MAX_BASE64_LENGTH = 8192;

export function decodeBase64Json(text: string): unknown {
  if (text.length > MAX_BASE64_LENGTH) throw new InvalidParam("too many or too long values to fit in the link");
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

/** Comma list; "" is the empty list. Each item is checked by `parse`; duplicates are refused. */
function readCommaList<T>(text: string, parse: (item: string) => T, max: number): T[] {
  const items = text === "" ? [] : text.split(",");
  if (items.length > max) throw new InvalidParam(`at most ${max} items`);
  if (new Set(items).size !== items.length) throw new InvalidParam("lists an item twice");
  return items.map(parse);
}

const readGroup = (item: string): GroupDimension => readOneOf(item, GROUP_DIMENSIONS);

function readColumn(item: string): string {
  if (!METRIC_BY_ID.get(item)?.available) throw new InvalidParam(`unknown column "${item}"`);
  return item;
}

function readSortItem(item: string): SortItem {
  const [colId = "", dir = ""] = item.split(":");
  if (colId !== GROUP_SORT_ID) readColumn(colId);
  return { colId, dir: readOneOf(dir, ["asc", "desc"] as const) };
}

function readSort(text: string): SortItem[] {
  const sort = readCommaList(text, readSortItem, METRIC_BY_ID.size + 1);
  if (new Set(sort.map((s) => s.colId)).size !== sort.length) throw new InvalidParam("sorts a column twice");
  return sort;
}

const encodeSort = (sort: readonly SortItem[]) => sort.map((s) => `${s.colId}:${s.dir}`).join(",");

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
  const preset = read(PARAM.view, (text) => readOneOf(text, VIEW_IDS), "default");
  const view: ReportView = {
    status: read(PARAM.status, (text) => readOneOf(text, STATUSES), DEFAULT_VIEW.status),
    groups: read(PARAM.groups, (text) => readCommaList(text, readGroup, GROUP_DIMENSIONS.length), VIEW_GROUPS[preset]),
    columns: read(PARAM.columns, (text) => readCommaList(text, readColumn, METRIC_BY_ID.size), null),
    sort: read(PARAM.sort, readSort, DEFAULT_SORT),
  };

  const query = range && { templateId, ...range, storeFeePct, dimensionFilters, metricFilters };
  return { query, view, issues };
}

const PARAM_LABEL: Readonly<Record<string, string>> = {
  [PARAM.dateRange]: "Date Range",
  [PARAM.storeFee]: "Store fee",
  [PARAM.dimensionFilters]: "Filters",
  [PARAM.metricFilters]: "Metric filters",
};

/**
 * Why this query cannot be run as it stands: the report on screen is whatever the link says, so a query the link
 * cannot carry whole (a filter value that is too long, too many values, too many lines) would be read back
 * without that part and run on more data than asked. Empty when the query survives the round trip.
 */
export function queryIssues(query: ReportQuery): string[] {
  const { issues } = decodeReportState(encodeReportState(query, DEFAULT_VIEW));
  return issues.map((issue) => {
    const [name = "", ...rest] = issue.split(": ");
    return `${PARAM_LABEL[name] ?? name}: ${rest.join(": ")}`;
  });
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
  const preset = viewOfGroups(view.groups);
  if (preset) set(PARAM.view, preset, preset === "default");
  else params.set(PARAM.groups, view.groups.join(","));
  if (view.columns) params.set(PARAM.columns, view.columns.join(","));
  const sort = encodeSort(view.sort);
  set(PARAM.sort, sort, sort === encodeSort(DEFAULT_SORT));
  return params;
}
