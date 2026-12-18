// Validation for data/games.json, shared by scripts/copy-data.mjs (Node), the browser CSV source and the
// /api/report route. No Node-only imports here so it can be bundled for the browser.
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
