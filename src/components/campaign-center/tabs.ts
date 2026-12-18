// Campaign Center tabs, shared by the server page (reads ?tab=) and the client tab bar.
export const CAMPAIGN_TABS = ["campaign-intel", "adgroup-intel", "activity-logs"] as const;
export type CampaignTab = (typeof CAMPAIGN_TABS)[number];
export const DEFAULT_CAMPAIGN_TAB: CampaignTab = "campaign-intel";

export const isCampaignTab = (value: unknown): value is CampaignTab =>
  typeof value === "string" && (CAMPAIGN_TABS as readonly string[]).includes(value);
