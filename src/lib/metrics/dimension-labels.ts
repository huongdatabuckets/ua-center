// Labels of the grouping column (docs/DATA.md "Chiều hiển thị").
import { NETWORKS, UNKNOWN_NETWORK_COLOR, type NetworkInfo } from "@/config/networks";
import type { Yyyymmdd } from "../data/types";
import { toUtcIso } from "../data/yyyymmdd";

const EMPTY_LABEL = "(none)";
const UNKNOWN_COUNTRY = "Unknown";
const COUNTRY_ALIASES: Readonly<Record<string, string>> = { UK: "GB" };
const COUNTRY_CODE = /^[A-Z]{2}$/;
const REGIONAL_INDICATOR_A = 0x1f1e6;
const LETTER_A = 65;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

export function networkInfo(raw: string): NetworkInfo {
  const known = NETWORKS[raw.trim().toLowerCase()];
  if (known) return known;
  const text = raw.trim();
  return { label: text ? text.charAt(0).toUpperCase() + text.slice(1) : EMPTY_LABEL, color: UNKNOWN_NETWORK_COLOR };
}

export function campaignLabel(network: string, campaign: string): string {
  const name = campaign.trim();
  if (name === "" || name.toLowerCase() === "none") {
    return network.trim().toLowerCase() === "organic" ? "Organic" : EMPTY_LABEL;
  }
  return name;
}

const flagOf = (code: string) =>
  String.fromCodePoint(...[...code].map((ch) => REGIONAL_INDICATOR_A + ch.charCodeAt(0) - LETTER_A));

export function countryLabel(raw: string): { flag: string; label: string; code: string } {
  const upper = raw.trim().toUpperCase();
  const code = COUNTRY_ALIASES[upper] ?? upper;
  const name = COUNTRY_CODE.test(code) && code !== "ZZ" ? regionNames.of(code) : undefined;
  if (!name || name === code) return { flag: "", label: UNKNOWN_COUNTRY, code: upper };
  return { flag: flagOf(code), label: `${name} (${code})`, code };
}

/** 20261213 → "2026-12-13 (Sun)". */
export function dateLabel(date: Yyyymmdd): string {
  const iso = toUtcIso(date);
  return `${iso.slice(0, 10)} (${WEEKDAYS[new Date(iso).getUTCDay()]})`;
}
