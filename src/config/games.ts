// Display helpers for games declared in data/games.json.
import type { GameInfo } from "@/lib/data/types";

const PLATFORM_LABELS: Readonly<Record<string, string>> = { android: "Android", ios: "iOS" };

export function platformLabel(platform: string): string {
  const key = platform.trim().toLowerCase();
  return PLATFORM_LABELS[key] ?? (key ? key.charAt(0).toUpperCase() + key.slice(1) : "");
}

/** Store page of the game, or null when the platform has no known store link. */
export function storeUrl(game: GameInfo): string | null {
  if (game.platform.trim().toLowerCase() !== "android") return null;
  return `https://play.google.com/store/apps/details?id=${encodeURIComponent(game.bundle)}`;
}
