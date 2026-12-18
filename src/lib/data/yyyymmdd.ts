// Dates as yyyymmdd numbers (the format Databuckets uses for `date` and `Install Range`). All arithmetic in UTC.
import type { Yyyymmdd } from "./types";

const DAY_MS = 86_400_000;
const YYYYMMDD_PATTERN = /^(\d{4})(\d{2})(\d{2})(?:\.0+)?$/;

function toUtcMs(value: Yyyymmdd): number {
  const year = Math.floor(value / 10_000);
  const month = Math.floor((value % 10_000) / 100);
  const day = value % 100;
  return Date.UTC(year, month - 1, day);
}

function fromUtcMs(ms: number): Yyyymmdd {
  const d = new Date(ms);
  return d.getUTCFullYear() * 10_000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

/** Parses 20261129, "20261129" or "20261129.0"; returns null when it is not a real calendar date. */
export function parseYyyymmdd(value: unknown): Yyyymmdd | null {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  const match = YYYYMMDD_PATTERN.exec(text);
  if (!match) return null;
  const candidate = Number(`${match[1]}${match[2]}${match[3]}`);
  return fromUtcMs(toUtcMs(candidate)) === candidate ? candidate : null;
}

export const shiftDays = (value: Yyyymmdd, days: number): Yyyymmdd => fromUtcMs(toUtcMs(value) + days * DAY_MS);

export const daysBetween = (from: Yyyymmdd, to: Yyyymmdd): number => Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS);

/** Today's date in UTC. */
export const todayUtc = (nowMs: number = Date.now()): Yyyymmdd => fromUtcMs(nowMs);

export const toUtcIso = (value: Yyyymmdd): string => new Date(toUtcMs(value)).toISOString();
