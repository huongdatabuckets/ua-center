// GET /data/games.json and /data/<file>.csv: the CSV snapshots of data/, served only to a signed-in viewer and only
// for the games they may open. The files are read from data/ on the server and are never copied into public/, so no
// path reaches them without this check.
import type { GameInfo } from "./types";

export const GAMES_FILE = "games.json";

const NO_STORE = { "Cache-Control": "no-store" };

export interface DataFileDeps {
  /** The signed-in viewer's games (null: every game), or null when nobody is signed in. */
  authorize(request: Request): { readonly games: readonly string[] | null } | null;
  loadGames(): Promise<readonly GameInfo[]>;
  /** The text of one file of data/, or null when it has not been added. Only called with a name games.json declares. */
  readFile(name: string): Promise<string | null>;
}

const refuse = (status: number, error: string): Response => Response.json({ success: false, data: null, error }, { status, headers: NO_STORE });

export function createDataFileHandler(deps: DataFileDeps) {
  return async function handle(request: Request, file: string): Promise<Response> {
    const viewer = deps.authorize(request);
    if (!viewer) return refuse(401, "Sign in first");
    const games = (await deps.loadGames()).filter((game) => viewer.games === null || viewer.games.includes(game.id));
    // The list itself only names the viewer's games, so nothing tells them which other games exist.
    if (file === GAMES_FILE) return Response.json(games, { headers: NO_STORE });
    // A file of a game the viewer may not open is answered like one that does not exist.
    if (!games.some((game) => game.files.includes(file))) return refuse(404, "No such data file");
    const text = await deps.readFile(file);
    if (text === null) return refuse(404, "This data file has not been added yet");
    return new Response(text, { headers: { ...NO_STORE, "Content-Type": "text/csv; charset=utf-8" } });
  };
}
