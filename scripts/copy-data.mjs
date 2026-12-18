// Copies the CSV snapshots declared in data/games.json into public/data/ so the browser can fetch them.
// Runs before `next dev` and `next build`. A missing CSV only warns (the file may not be exported yet);
// an invalid games.json fails the run because every page depends on it.
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GAMES_FILE = "games.json";
const SAFE_FILE_NAME = /^[A-Za-z0-9._-]+\.csv$/;

/**
 * @typedef {{ id: string, name: string, bundle: string, platform: string, publisher: string,
 *   orgId: number, insightId: number, files: string[] }} GameConfig
 */

/** @param {unknown} value @param {string} where */
function requireString(value, where) {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`${where} must be a non-empty string`);
  return value;
}

/** @param {unknown} value @param {string} where */
function requireInteger(value, where) {
  if (!Number.isInteger(value)) throw new Error(`${where} must be an integer`);
  return /** @type {number} */ (value);
}

/** @param {unknown} entry @param {number} index @returns {GameConfig} */
function parseGame(entry, index) {
  if (typeof entry !== "object" || entry === null) throw new Error(`games.json[${index}] must be an object`);
  const raw = /** @type {Record<string, unknown>} */ (entry);
  const id = requireString(raw.id, `games.json[${index}].id`);
  const where = (/** @type {string} */ field) => `games.json game "${id}": ${field}`;
  if (!Array.isArray(raw.files)) throw new Error(`${where("files")} must be an array of CSV file names`);
  const files = raw.files.map((file, i) => {
    const name = requireString(file, where(`files[${i}]`));
    if (!SAFE_FILE_NAME.test(name)) throw new Error(`${where(`files[${i}]`)} has an invalid file name "${name}"`);
    return name;
  });
  return {
    id,
    name: requireString(raw.name, where("name")),
    bundle: requireString(raw.bundle, where("bundle")),
    platform: requireString(raw.platform, where("platform")),
    publisher: requireString(raw.publisher, where("publisher")),
    orgId: requireInteger(raw.orgId, where("orgId")),
    insightId: requireInteger(raw.insightId, where("insightId")),
    files,
  };
}

/**
 * Validates the raw text of data/games.json.
 * @param {string} text
 * @returns {GameConfig[]}
 */
export function parseGamesJson(text) {
  /** @type {unknown} */
  let json;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`games.json is not valid JSON: ${/** @type {Error} */ (error).message}`);
  }
  if (!Array.isArray(json)) throw new Error("games.json must be an array of games");
  const games = json.map(parseGame);
  const seen = new Set();
  for (const game of games) {
    if (seen.has(game.id)) throw new Error(`games.json has a duplicate game id "${game.id}"`);
    seen.add(game.id);
  }
  return games;
}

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
