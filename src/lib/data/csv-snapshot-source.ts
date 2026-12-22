// Phase 1 DataSource: CSV snapshots exported from Databuckets, read from data/ and served at /data/<file> by a
// route that checks the viewer's games (data-file-api.ts).
import Papa from "papaparse";
import { parseGamesJson } from "../../../scripts/games-schema.mjs";
import { applyLoadParams, assertUniqueLeafKeys, validateLoadParams } from "./apply-load-params";
import { findMissingColumns } from "./columns";
import { toLeafRow } from "./to-leaf-row";
import { DataLoadError, type DataSource, type GameInfo, type LeafRow, type LoadParams } from "./types";

/** Returns the text of a file under the data folder, e.g. "games.json"; throws DataLoadError("FILE_NOT_FOUND"). */
export type FetchText = (path: string) => Promise<string>;

const GAMES_FILE = "games.json";
const HEADER_ROW_OFFSET = 2; // papaparse rows are 0-based and the header is line 1

/** Throws MISSING_COLUMNS when a result lacks a column the app needs. */
export function assertLeafColumns(columns: readonly string[], source: string): void {
  const missing = findMissingColumns(columns);
  if (missing.length > 0) {
    throw new DataLoadError("MISSING_COLUMNS", `${source}: missing columns ${missing.join(", ")}`);
  }
}

/** Reads a result table ({ columns, rows } as Databuckets returns it) into LeafRows, like a CSV file. */
export function parseLeafTable(columns: readonly string[], rows: readonly (readonly unknown[])[], source: string): LeafRow[] {
  assertLeafColumns(columns, source);
  return rows.map((row, i) => {
    if (row.length !== columns.length) {
      throw new DataLoadError("CSV_PARSE", `${source} row ${i + 1}: ${row.length} values for ${columns.length} columns`);
    }
    return toLeafRow(Object.fromEntries(columns.map((column, c) => [column, row[c]])), `${source} row ${i + 1}`);
  });
}

/** Parses one CSV file into LeafRows. Errors name the file and the 1-based line. */
export function parseLeafCsv(text: string, fileName: string): LeafRow[] {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (header) => header.replace(/^\uFEFF/, "").trim(),
  });

  assertLeafColumns(result.meta.fields ?? [], fileName);
  const [firstError] = result.errors;
  if (firstError) {
    const line = (firstError.row ?? 0) + HEADER_ROW_OFFSET;
    throw new DataLoadError("CSV_PARSE", `${fileName} row ${line}: ${firstError.message}`);
  }
  return result.data.map((record, i) => toLeafRow(record, `${fileName} row ${i + HEADER_ROW_OFFSET}`));
}

/** Reads every CSV of a game once, keeps the parsed rows, and filters them per request. */
export class CsvSnapshotSource implements DataSource {
  private games: Promise<readonly GameInfo[]> | null = null;
  private readonly rowsByGame = new Map<string, Promise<readonly LeafRow[]>>();

  constructor(private readonly fetchText: FetchText) {}

  listGames(): Promise<readonly GameInfo[]> {
    this.games ??= this.fetchText(GAMES_FILE)
      .then((text) => parseGamesJson(text) as readonly GameInfo[])
      .catch((error: unknown) => {
        this.games = null;
        throw error;
      });
    return this.games;
  }

  /** Refresh: the game list and the CSV files are read again on the next load. */
  invalidate(): void {
    this.games = null;
    this.rowsByGame.clear();
  }

  async load(gameId: string, params: LoadParams): Promise<readonly LeafRow[]> {
    const checked = validateLoadParams({ ...params });
    const game = (await this.listGames()).find((g) => g.id === gameId);
    if (!game) throw new DataLoadError("GAME_NOT_FOUND", `unknown game "${gameId}"`);
    return applyLoadParams(await this.rowsOf(game), checked);
  }

  private rowsOf(game: GameInfo): Promise<readonly LeafRow[]> {
    const cached = this.rowsByGame.get(game.id);
    if (cached) return cached;
    const pending = this.readGame(game).catch((error: unknown) => {
      this.rowsByGame.delete(game.id);
      throw error;
    });
    this.rowsByGame.set(game.id, pending);
    return pending;
  }

  private async readGame(game: GameInfo): Promise<readonly LeafRow[]> {
    const files = await Promise.all(game.files.map(async (file) => parseLeafCsv(await this.fetchText(file), file)));
    const rows = files.flat();
    assertUniqueLeafKeys(rows, `game "${game.id}" (${game.files.join(", ")})`);
    return rows;
  }
}
