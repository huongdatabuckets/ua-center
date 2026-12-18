// Toolbar "View:" presets (docs/SPEC.md "Thanh công cụ"). SKAN stays hidden until an iOS game has SKAN data.
import type { GroupDimension } from "@/lib/metrics/aggregate";

export type ViewId = "default" | "country";

export const VIEW_IDS: readonly ViewId[] = ["default", "country"];

export const VIEW_LABELS: Readonly<Record<ViewId, string>> = { default: "Default", country: "Country" };

export const VIEW_GROUPS: Readonly<Record<ViewId, readonly GroupDimension[]>> = {
  default: ["network", "campaign", "country", "date"],
  country: ["country", "network", "campaign", "date"],
};
