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
  readonly source: DataSource;
  readonly queryKey: string;
  readonly refresh: number;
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
  readonly refresh: () => void;
}

function useRangeRows(gameId: string, query: ReportQuery | null, queryKey: string | null, refresh: number) {
  const { source } = useDataSource();
  const [loaded, setLoaded] = useState<LoadedRange | null>(null);

  useEffect(() => {
    if (!query || !queryKey) return;
    let cancelled = false;
    source
      .load(gameId, toLoadParams(query, query.dimensionFilters))
      .then(
        (rows) => ({ source, queryKey, refresh, rows }),
        (error: unknown) => ({ source, queryKey, refresh, error: loadErrorMessage(error, "Could not run the report") }),
      )
      .then((result) => {
        if (!cancelled) setLoaded(result);
      });
    return () => {
      cancelled = true;
    };
  }, [gameId, source, query, queryKey, refresh]);

  const isCurrent = loaded && loaded.source === source && loaded.queryKey === queryKey && loaded.refresh === refresh;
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
  const [refreshCount, setRefreshCount] = useState(0);
  const loaded = useRangeRows(gameId, query, queryKey, refreshCount);
  const { view } = decoded;
  const topLevel = view.groups[0];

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
    });
    return { status: "ready", report };
  }, [query, gameData, loaded, view.status, topLevel]);

  const refresh = useCallback(() => setRefreshCount((count) => count + 1), []);

  const run = useCallback(
    (next: ReportQuery) => {
      const params = encodeReportState(next, view, new URLSearchParams(search)).toString();
      // Same URL: nothing would change, so run the same query again, as Cost Center does.
      if (params === search) refresh();
      else router.push(`${pathname}?${params}`, { scroll: false });
    },
    [view, search, pathname, router, refresh],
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
