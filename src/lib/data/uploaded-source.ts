// "Nạp CSV" (OPEN-QUESTIONS #14): rows a user loads from a local CSV replace one game's data for this browser session.
// Returns a new DataSource each time; earlier sources keep their own rows.
import { applyLoadParams, assertUniqueLeafKeys, validateLoadParams } from "./apply-load-params";
import { DataLoadError, type DataSource, type LeafRow, type LoadParams } from "./types";

/** Range covering any data, for "load everything" (All Apps summary, default date range). */
export const ALL_DATES: LoadParams = { from: 20000101, to: 20991231 };

export function withUploadedRows(base: DataSource, gameId: string, rows: readonly LeafRow[]): DataSource {
  assertUniqueLeafKeys(rows, `uploaded CSV for "${gameId}"`);
  const uploaded = [...rows];
  return {
    listGames: () => base.listGames(),
    async load(id, params) {
      if (id !== gameId) return base.load(id, params);
      const checked = validateLoadParams({ ...params });
      if (!(await base.listGames()).some((g) => g.id === id)) {
        throw new DataLoadError("GAME_NOT_FOUND", `unknown game "${id}"`);
      }
      return applyLoadParams(uploaded, checked);
    },
  };
}
