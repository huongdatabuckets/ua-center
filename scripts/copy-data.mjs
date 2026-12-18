// Copies the CSV snapshots declared in data/games.json into public/data/ so the browser can fetch them.
// Runs before `next dev` and `next build`. A missing CSV only warns (the file may not be exported yet);
// an invalid games.json fails the run because every page depends on it.
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseGamesJson } from "./games-schema.mjs";

export { parseGamesJson };

const GAMES_FILE = "games.json";
/**
 * @param {{ dataDir: string, outDir: string }} options
 * @returns {Promise<{ copied: string[], missing: { gameId: string, file: string }[] }>}
 */
export async function copyGameData({ dataDir, outDir }) {
  const gamesPath = join(dataDir, GAMES_FILE);
  if (!existsSync(gamesPath)) throw new Error(`games.json not found at ${gamesPath}`);
  const games = parseGamesJson(await readFile(gamesPath, "utf8"));

  await mkdir(outDir, { recursive: true });
  const stale = (await readdir(outDir)).filter((name) => name.endsWith(".csv"));
  await Promise.all(stale.map((name) => rm(join(outDir, name), { force: true })));

  const declared = games.flatMap((game) => game.files.map((file) => ({ gameId: game.id, file })));
  const present = declared.filter(({ file }) => existsSync(join(dataDir, file)));
  const missing = declared.filter(({ file }) => !existsSync(join(dataDir, file)));

  await Promise.all(present.map(({ file }) => copyFile(join(dataDir, file), join(outDir, file))));
  await writeFile(join(outDir, GAMES_FILE), `${JSON.stringify(games, null, 2)}\n`);

  return { copied: present.map(({ file }) => file), missing };
}

async function main() {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const { copied, missing } = await copyGameData({ dataDir: join(root, "data"), outDir: join(root, "public", "data") });
  console.info(`[copy-data] copied ${copied.length} CSV file(s) to public/data/`);
  for (const { gameId, file } of missing) {
    console.warn(`[copy-data] WARNING: data/${file} (game "${gameId}") not found; that game will show a "no data" message.`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`[copy-data] ERROR: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
