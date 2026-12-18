// Number formats of Cost Center cells (reference/COSTCENTER-UI.md "Định dạng số").
import type { MetricFormat } from "@/config/metrics";

const USD_WHOLE_FROM = 1000;
const usdWhole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const usdSmall = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });
const twoDecimals = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function usd(value: number): string {
  const abs = Math.abs(value);
  const text = abs >= USD_WHOLE_FROM ? usdWhole.format(abs) : usdSmall.format(abs);
  const shown = text === "0" ? "$0" : `$${text}`;
  return value < 0 && text !== "0" ? `-${shown}` : shown;
}

/** Cell text; blank for null or non-finite values. */
export function formatMetric(value: number | null, format: MetricFormat): string {
  if (value === null || !Number.isFinite(value)) return "";
  switch (format) {
    case "usd":
      return usd(value);
    case "pct":
      return `${twoDecimals.format(value)}%`;
    case "int":
      return whole.format(value);
    case "d2":
      return twoDecimals.format(value);
  }
}

const AXIS_COMPACT_FROM = 1000;
const axisCompact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const axisSmall = new Intl.NumberFormat("en-US", { maximumFractionDigits: 3 });

/** Mini chart axis labels: short and without currency ("1K", "601.333"), as in reference/screenshots/10. */
export function formatAxisValue(value: number, format: MetricFormat): string {
  const formatter = Math.abs(value) >= AXIS_COMPACT_FROM ? axisCompact : format === "int" ? whole : axisSmall;
  const text = formatter.format(value);
  return format === "pct" ? `${text}%` : text;
}
