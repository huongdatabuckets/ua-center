"use client";

// Browser-side DataSource: CSV snapshots under /data (copied by scripts/copy-data.mjs) plus CSVs the user loads
// with "Load CSV" for this session. Pages read data only through useDataSource().
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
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
  /** Changes whenever the source changes, so views can reload. */
  readonly version: number;
  /** Parses a local CSV and serves it for the game; throws DataLoadError with a readable message. */
  readonly uploadCsv: (gameId: string, file: File) => Promise<number>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState(() => ({ source: new CsvSnapshotSource(fetchDataFile) as DataSource, version: 0 }));

  const uploadCsv = useCallback(async (gameId: string, file: File) => {
    checkUploadSize(file.size, file.name);
    const rows = parseLeafCsv(await file.text(), file.name);
    setState((current) => ({ source: withUploadedRows(current.source, gameId, rows), version: current.version + 1 }));
    return rows.length;
  }, []);

  const value = useMemo(() => ({ ...state, uploadCsv }), [state, uploadCsv]);
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useDataSource(): DataContextValue {
  const value = useContext(DataContext);
  if (!value) throw new Error("useDataSource must be used inside <DataProvider>");
  return value;
}
