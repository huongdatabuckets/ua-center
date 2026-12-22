"use client";

// Every loaded row of one game, plus what it covers. The form needs it for the Date Range bounds and the
// "Enter filters" values; campaign status needs it for the last data date.
import { useEffect, useState } from "react";
import { useDataSource } from "@/components/data/DataProvider";
import { dataExtent, type DataExtent } from "@/lib/data/data-extent";
import { DataLoadError, type DataSource, type LeafRow } from "@/lib/data/types";
import { ALL_DATES } from "@/lib/data/uploaded-source";

export type GameDataState =
  | { readonly status: "loading" }
  | { readonly status: "ready"; readonly rows: readonly LeafRow[]; readonly extent: DataExtent | null }
  | { readonly status: "error"; readonly message: string };

export const loadErrorMessage = (error: unknown, fallback: string): string =>
  error instanceof DataLoadError ? error.message : fallback;

export function useGameData(gameId: string): GameDataState {
  const { source, version } = useDataSource();
  const [loaded, setLoaded] = useState<{ source: DataSource; version: number; gameId: string; state: GameDataState } | null>(null);

  useEffect(() => {
    let cancelled = false;
    source
      .load(gameId, ALL_DATES)
      .then((rows): GameDataState => ({ status: "ready", rows, extent: dataExtent(rows) }))
      .catch((error: unknown): GameDataState => ({ status: "error", message: loadErrorMessage(error, "Could not read the data") }))
      .then((state) => {
        if (!cancelled) setLoaded({ source, version, gameId, state });
      });
    return () => {
      cancelled = true;
    };
    // `version` changes on Refresh: the game is loaded again, and an earlier failure does not stick.
  }, [gameId, source, version]);

  const isCurrent = loaded && loaded.source === source && loaded.version === version && loaded.gameId === gameId;
  return isCurrent ? loaded.state : { status: "loading" };
}
