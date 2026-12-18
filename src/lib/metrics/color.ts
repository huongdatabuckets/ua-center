// Cell painting (reference/COSTCENTER-UI.md "Tô màu ô"): data bar or heatmap, scaled by value / max of the same
// column among rows of the same level and parent. Total row and blank / zero cells are not painted.
import type { MetricPaint } from "@/config/metrics";

export interface CellPaint {
  readonly backgroundImage?: string;
  readonly backgroundColor?: string;
  readonly color?: string;
}

/** Colours under and inside painted cells; the grid picks the pair for its theme. */
export interface PaintColors {
  readonly background: string;
  readonly bar: string;
}

export const LIGHT_PAINT: PaintColors = { background: "white", bar: "#dbedfa" };
/** Dark theme: the grid's own background, and a dark blue bar so light text stays readable (reference 17). */
export const DARK_PAINT: PaintColors = { background: "var(--ag-background-color)", bar: "#1f3a56" };
const HEAT_SATURATION = "65%";
const HEAT_LIGHTNESS = "45%";
/** From this share of the max, heatmap text turns white (OPEN-QUESTIONS #7). */
const WHITE_TEXT_FROM_PCT = 65;
const PERCENT = 100;

const pctText = (pct: number) => `${Math.round(pct * PERCENT) / PERCENT}%`;

export function siblingMax(values: readonly (number | null)[]): number | null {
  const max = values.reduce<number>((best, v) => (v !== null && v > best ? v : best), 0);
  return max > 0 ? max : null;
}

export function cellPaint(
  value: number | null,
  max: number | null,
  paint: MetricPaint,
  { background, bar }: PaintColors = LIGHT_PAINT,
): CellPaint | null {
  if (paint.kind === "none" || value === null || max === null || value <= 0 || max <= 0) return null;
  const pct = Math.min(PERCENT, (value / max) * PERCENT);
  if (paint.kind === "bar") {
    return { backgroundImage: `linear-gradient(to right, ${bar} ${pctText(pct)}, ${background} 0%)` };
  }
  const backgroundColor = `color-mix(in srgb, hsl(${paint.hue}, ${HEAT_SATURATION}, ${HEAT_LIGHTNESS}) ${pctText(pct)}, ${background})`;
  return pct >= WHITE_TEXT_FROM_PCT ? { backgroundColor, color: "white" } : { backgroundColor };
}
