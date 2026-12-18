// Display names and icon colors of ad networks (raw AppsFlyer media source → label). Our own colors, no brand assets.
export interface NetworkInfo {
  readonly label: string;
  readonly color: string;
}

export const UNKNOWN_NETWORK_COLOR = "#8c8c8c";

export const NETWORKS: Readonly<Record<string, NetworkInfo>> = {
  applovin: { label: "Applovin", color: "#1f6feb" },
  unity: { label: "Unity", color: "#262626" },
  unityads_int: { label: "Unity", color: "#262626" },
  googleadwords_int: { label: "Google", color: "#34a853" },
  tiktokglobal_int: { label: "TikTok", color: "#d4145a" },
  bytedanceglobal_int: { label: "TikTok", color: "#d4145a" },
  "facebook ads": { label: "Facebook", color: "#3b5bdb" },
  facebook: { label: "Facebook", color: "#3b5bdb" },
  mintegral_int: { label: "Mintegral", color: "#f08c00" },
  mintegral: { label: "Mintegral", color: "#f08c00" },
  organic: { label: "Organic", color: "#52c41a" },
  unattributed: { label: "Unattributed", color: "#bfbfbf" },
};
