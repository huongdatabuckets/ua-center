// Toolbar "View:" presets (docs/SPEC.md "Thanh công cụ"). SKAN stays hidden until an iOS game has SKAN data.
import type { GroupDimension } from "@/lib/metrics/aggregate";

export type ViewId = "default" | "country";

export const VIEW_IDS: readonly ViewId[] = ["default", "country"];

export const VIEW_LABELS: Readonly<Record<ViewId, string>> = { default: "Default", country: "Country" };

export const VIEW_GROUPS: Readonly<Record<ViewId, readonly GroupDimension[]>> = {
  default: ["network", "campaign", "country", "date"],
  country: ["country", "network", "campaign", "date"],
};

/** Every dimension the table can group by, in the order of the Columns panel (reference/COSTCENTER-UI.md). */
export const GROUP_DIMENSIONS: readonly GroupDimension[] = ["date", "network", "campaign", "country"];

export const GROUP_LABELS: Readonly<Record<GroupDimension, string>> = {
  date: "Date",
  network: "Ad Network",
  campaign: "Campaign",
  country: "Country",
};

export const sameList = <T>(a: readonly T[], b: readonly T[]): boolean => a.length === b.length && a.every((x, i) => x === b[i]);

/** The preset a grouping matches, or null when the user built their own in the Columns panel. */
export const viewOfGroups = (groups: readonly GroupDimension[]): ViewId | null =>
  VIEW_IDS.find((id) => sameList(VIEW_GROUPS[id], groups)) ?? null;
