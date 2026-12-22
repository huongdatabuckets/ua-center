"use client";

// Browser-side DataSource: live numbers through /api/report when the server has Databuckets MCP
// configured, otherwise CSV snapshots under /data (read from data/ by a route that checks the viewer's games); plus CSVs the user loads with
// "Load CSV" for this session. Pages read data only through useDataSource().
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { TOKEN_REQUIRED_STATUS, tokenPath } from "@/lib/auth/next-path";
import { ApiSource } from "@/lib/data/api-source";
import { CsvSnapshotSource, parseLeafCsv } from "@/lib/data/csv-snapshot-source";
import { DataLoadError, type DataSource } from "@/lib/data/types";
import { checkUploadSize, withUploadedRows } from "@/lib/data/uploaded-source";

const HTTP_NOT_FOUND = 404;

export async function fetchDataFile(path: string): Promise<string> {
  const response = await fetch(`/data/${encodeURIComponent(path)}`, { cache: "no-store" });
  if (response.status === HTTP_NOT_FOUND) throw new DataLoadError("FILE_NOT_FOUND", `data/${path} has not been added yet`);
  if (!response.ok) throw new DataLoadError("FILE_NOT_FOUND", `data/${path} could not be read (HTTP ${response.status})`);
  return response.text();
}

interface DataContextValue {
  readonly source: DataSource;
  /** Changes whenever the source changes or is refreshed, so views can reload. */
  readonly version: number;
  /** Refresh: drops what the source kept from earlier loads and makes every view load again. */
  readonly refresh: () => void;
  /** Parses a local CSV and serves it for the game; throws DataLoadError with a readable message. */
  readonly uploadCsv: (gameId: string, file: File) => Promise<number>;
}

const DataContext = createContext<DataContextValue | null>(null);

async function fetchJson(url: string): Promise<{ status: number; body: unknown }> {
  const response = await fetch(url, { cache: "no-store" });
  // No usable MCP token yet: open the token page and come back to this page once it is saved.
  if (response.status === TOKEN_REQUIRED_STATUS) window.location.assign(tokenPath(`${window.location.pathname}${window.location.search}`));
  return { status: response.status, body: await response.json().catch(() => null) };
}

function initialSource(live: boolean): DataSource {
  const snapshots = new CsvSnapshotSource(fetchDataFile);
  return live ? new ApiSource({ listGames: () => snapshots.listGames(), fetchJson }) : snapshots;
}

export function DataProvider({ children, live = false }: { children: ReactNode; live?: boolean }) {
  const [state, setState] = useState(() => ({ source: initialSource(live), version: 0 }));

  const uploadCsv = useCallback(async (gameId: string, file: File) => {
    checkUploadSize(file.size, file.name);
    const rows = parseLeafCsv(await file.text(), file.name);
    setState((current) => ({ source: withUploadedRows(current.source, gameId, rows), version: current.version + 1 }));
    return rows.length;
  }, []);

  const { source } = state;
  const refresh = useCallback(() => {
    source.invalidate?.();
    setState((current) => ({ ...current, version: current.version + 1 }));
  }, [source]);

  const value = useMemo(() => ({ ...state, uploadCsv, refresh }), [state, uploadCsv, refresh]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useDataSource(): DataContextValue {
  const value = useContext(DataContext);
  if (!value) throw new Error("useDataSource must be used inside <DataProvider>");
  return value;
}
