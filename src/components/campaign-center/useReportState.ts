"use client";

// The report on screen is whatever the URL says (docs/SPEC.md "Trạng thái ... lưu trên URL"): Run writes the
// query into the URL, the toolbar writes the view, and this hook loads and filters the rows for that state.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useDataSource } from "@/components/data/DataProvider";
import type { DataSource } from "@/lib/data/types";
import { selectReportRows, type ReportRows } from "@/lib/metrics/report-rows";
import { decodeReportState, encodeReportState, type ReportQuery, type ReportView } from "@/lib/url-state/codec";
import { loadReportData, type ReportData } from "./report-data";
import { loadErrorMessage, type GameDataState } from "./useGameData";

export type ReportResult =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "ready"; readonly report: ReportRows };

interface LoadedRange {
  readonly gameId: string;
  readonly source: DataSource;
  readonly queryKey: string;
  readonly version: number;
  readonly data?: ReportData;
  readonly error?: string;
}

export interface ReportState {
  readonly query: ReportQuery | null;
  /** Stable text form of the query; changes only when the query does. */
  readonly queryKey: string | null;
  readonly view: ReportView;
  readonly issues: readonly string[];
  readonly result: ReportResult;
  /**
   * The game's data as the form should see it: what the last report was read against when there is one (the
   * source may have renewed its data since the page opened), otherwise what the page loaded first.
   */
  readonly gameData: GameDataState;
  readonly run: (query: ReportQuery) => void;
  readonly setView: (view: ReportView) => void;
  /**
   * Refresh: loads the data again. Given the form's current draft, the report also switches to it, so what is
   * typed in the form and what the table shows never disagree after a Refresh.
   */
  readonly refresh: (draft?: ReportQuery | null) => void;
}

function useRangeRows(gameId: string, query: ReportQuery | null, queryKey: string | null) {
  const { source, version } = useDataSource();
  const [loaded, setLoaded] = useState<LoadedRange | null>(null);

  useEffect(() => {
    if (!query || !queryKey) return;
    let cancelled = false;
    loadReportData(source, gameId, query)
      .then(
        (data) => ({ gameId, source, queryKey, version, data }),
        (error: unknown) => ({ gameId, source, queryKey, version, error: loadErrorMessage(error, "Could not run the report") }),
      )
      .then((result) => {
        if (!cancelled) setLoaded(result);
      });
    return () => {
      cancelled = true;
    };
  }, [gameId, source, query, queryKey, version]);

  const sameData = loaded && loaded.gameId === gameId && loaded.source === source && loaded.version === version;
  return {
    /** The load of the query on screen, once it has answered. */
    current: sameData && loaded.queryKey === queryKey ? loaded : null,
    /** The game data of the last report that loaded, whatever its query: the newest copy this page has. */
    game: sameData ? (loaded.data?.game ?? null) : null,
  };
}

export function useReportState(gameId: string, firstGameData: GameDataState): ReportState {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const decoded = useMemo(() => decodeReportState(new URLSearchParams(search)), [search]);
  const queryKey = decoded.query ? JSON.stringify(decoded.query) : null;
  // Re-created only when the query text changes, so toolbar changes do not reload the rows.
  const query = useMemo(() => (queryKey ? (JSON.parse(queryKey) as ReportQuery) : null), [queryKey]);
  const { refresh: reload } = useDataSource();
  const { current: loaded, game: reportGame } = useRangeRows(gameId, query, queryKey);
  const gameData = useMemo((): GameDataState => (reportGame ? { status: "ready", ...reportGame } : firstGameData), [reportGame, firstGameData]);
  const { view } = decoded;
  const topLevel = view.groups[0];
  const storeFeePct = query?.storeFeePct ?? 0;
  const lastDataDate = gameData.status === "ready" ? gameData.extent?.last : undefined;
  // One context per (store fee, last data date): leaf accumulators are cached per context, so toolbar changes
  // (status, grouping) reuse them instead of rebuilding every leaf.
  const ctx = useMemo(() => (lastDataDate === undefined ? undefined : { storeFeePct, lastDataDate }), [storeFeePct, lastDataDate]);

  const result = useMemo((): ReportResult => {
    if (!query) return { status: "idle" };
    if (loaded?.error) return { status: "error", message: loaded.error };
    if (!loaded?.data) return { status: "loading" };
    // Rows, last data date and campaign status all from the one copy the report was read against.
    const { rows, game } = loaded.data;
    if (!game.extent) return { status: "error", message: "The data has no rows" };
    const report = selectReportRows({
      rangeRows: rows,
      allRows: game.rows,
      lastDataDate: game.extent.last,
      storeFeePct: query.storeFeePct,
      dimensionFilters: query.dimensionFilters,
      metricFilters: query.metricFilters,
      status: view.status,
      topLevel,
      previousCtx: ctx,
    });
    return { status: "ready", report };
  }, [query, loaded, view.status, topLevel, ctx]);

  /** Puts the query in the URL; false when it already is the one on screen (even with parameters in another order). */
  const show = useCallback(
    (next: ReportQuery): boolean => {
      const params = encodeReportState(next, view, new URLSearchParams(search)).toString();
      const sameQuery = params === search || JSON.stringify(decodeReportState(new URLSearchParams(params)).query) === queryKey;
      if (!sameQuery) router.push(`${pathname}?${params}`, { scroll: false });
      return !sameQuery;
    },
    [view, search, queryKey, pathname, router],
  );

  const refresh = useCallback(
    (draft?: ReportQuery | null) => {
      reload();
      if (draft) show(draft);
    },
    [reload, show],
  );

  // Same query: nothing would reload, so load the data again, as Cost Center does.
  const run = useCallback(
    (next: ReportQuery) => {
      if (!show(next)) reload();
    },
    [show, reload],
  );

  const setView = useCallback(
    (next: ReportView) => {
      const params = encodeReportState(query, next, new URLSearchParams(search)).toString();
      router.replace(params ? `${pathname}?${params}` : pathname, { scroll: false });
    },
    [query, search, pathname, router],
  );

  return { query, queryKey, view, issues: decoded.issues, result, gameData, run, setView, refresh };
}
