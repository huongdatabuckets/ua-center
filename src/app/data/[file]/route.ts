// GET /data/games.json and /data/<file>.csv (src/lib/data/data-file-api.ts): checked per game, read from data/.
import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createDataFileHandler } from "@/lib/data/data-file-api";
import { readServerGames } from "@/lib/data/server-games";
import { requestViewer } from "@/server/auth/handlers";

export const dynamic = "force-dynamic";

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException | null)?.code === "ENOENT";

const handler = createDataFileHandler({
  authorize: requestViewer,
  loadGames: readServerGames,
  // `name` is one of the file names of games.json, which parseGamesJson limits to plain *.csv names.
  readFile: (name) =>
    readFile(join(process.cwd(), "data", name), "utf8").catch((error: unknown) => {
      if (isMissing(error)) return null;
      throw error;
    }),
});

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }): Promise<Response> {
  return handler(request, (await params).file);
}
