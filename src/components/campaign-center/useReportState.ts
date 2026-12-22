"use client";

// The report on screen is whatever the URL says (docs/SPEC.md "Trạng thái ... lưu trên URL"): Run writes the
// query into the URL, the toolbar writes the view, and this hook loads and filters the rows for that state.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useDataSource } from "@/components/data/DataProvider";
import type { DataSource, LeafRow } from "@/lib/data/types";
import { selectReportRows, toLoadParams, type ReportRows } from "@/lib/metrics/report-rows";
import { decodeReportState, encodeReportState, type ReportQuery, type ReportView } from "@/lib/url-state/codec";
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
  readonly rows?: readonly LeafRow[];
  readonly error?: string;
}

export interface ReportState {
  readonly query: ReportQuery | null;
  /** Stable text form of the query; changes only when the query does. */
  readonly queryKey: string | null;
  readonly view: ReportView;
  readonly issues: readonly string[];
  readonly result: ReportResult;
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
    source
      .load(gameId, toLoadParams(query, query.dimensionFilters))
      .then(
        (rows) => ({ gameId, source, queryKey, version, rows }),
        (error: unknown) => ({ gameId, source, queryKey, version, error: loadErrorMessage(error, "Could not run the report") }),
      )
      .then((result) => {
        if (!cancelled) setLoaded(result);
      });
    return () => {
      cancelled = true;
    };
  }, [gameId, source, query, queryKey, version]);

  const isCurrent = loaded && loaded.gameId === gameId && loaded.source === source && loaded.queryKey === queryKey && loaded.version === version;
  return isCurrent ? loaded : null;
}

export function useReportState(gameId: string, gameData: GameDataState): ReportState {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const decoded = useMemo(() => decodeReportState(new URLSearchParams(search)), [search]);
  const queryKey = decoded.query ? JSON.stringify(decoded.query) : null;
  // Re-created only when the query text changes, so toolbar changes do not reload the rows.
  const query = useMemo(() => (queryKey ? (JSON.parse(queryKey) as ReportQuery) : null), [queryKey]);
  const { refresh: reload } = useDataSource();
  const loaded = useRangeRows(gameId, query, queryKey);
  const { view } = decoded;
  const topLevel = view.groups[0];
  const storeFeePct = query?.storeFeePct ?? 0;
  const lastDataDate = gameData.status === "ready" ? gameData.extent?.last : undefined;
  // One context per (store fee, last data date): leaf accumulators are cached per context, so toolbar changes
  // (status, grouping) reuse them instead of rebuilding every leaf.
  const ctx = useMemo(() => (lastDataDate === undefined ? undefined : { storeFeePct, lastDataDate }), [storeFeePct, lastDataDate]);

  const result = useMemo((): ReportResult => {
    if (!query) return { status: "idle" };
    if (gameData.status === "error") return { status: "error", message: gameData.message };
    if (loaded?.error) return { status: "error", message: loaded.error };
    if (gameData.status !== "ready" || !loaded?.rows) return { status: "loading" };
    if (!gameData.extent) return { status: "error", message: "The data has no rows" };
    const report = selectReportRows({
      rangeRows: loaded.rows,
      allRows: gameData.rows,
      lastDataDate: gameData.extent.last,
      storeFeePct: query.storeFeePct,
      dimensionFilters: query.dimensionFilters,
      metricFilters: query.metricFilters,
      status: view.status,
      topLevel,
      previousCtx: ctx,
    });
    return { status: "ready", report };
  }, [query, gameData, loaded, view.status, topLevel, ctx]);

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

  return { query, queryKey, view, issues: decoded.issues, result, run, setView, refresh };
}
