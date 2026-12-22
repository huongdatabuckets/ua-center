import { describe, expect, test, vi } from "vitest";
import { createDataFileHandler, type DataFileDeps } from "./data-file-api";
import type { GameInfo } from "./types";

const game = (id: string, files: string[]): GameInfo => ({ id, name: id, bundle: `com.${id}`, platform: "android", publisher: "P", orgId: 1, insightId: 2, files });
const GAMES = [game("slicemaster", ["slice.csv"]), game("lastcombat", ["combat.csv", "combat_b.csv"])];
const FILES: Record<string, string> = { "slice.csv": "slice numbers", "combat.csv": "combat numbers" };

function setup(games: readonly string[] | null | "signed-out", overrides: Partial<DataFileDeps> = {}) {
  const readFile = vi.fn(async (name: string) => FILES[name] ?? null);
  const handle = createDataFileHandler({
    authorize: () => (games === "signed-out" ? null : { games }),
    loadGames: async () => GAMES,
    readFile,
    ...overrides,
  });
  const get = (file: string) => handle(new Request(`http://localhost/data/${file}`), file);
  return { get, readFile };
}

describe("/data files", () => {
  test("nobody signed in gets nothing, and no file is read", async () => {
    const { get, readFile } = setup("signed-out");

    expect((await get("games.json")).status).toBe(401);
    expect((await get("slice.csv")).status).toBe(401);
    expect(readFile).not.toHaveBeenCalled();
  });

  test("a viewer of one game sees only that game in the list and can read only its files", async () => {
    const { get, readFile } = setup(["lastcombat"]);

    const list = (await (await get("games.json")).json()) as GameInfo[];
    const own = await get("combat.csv");
    const other = await get("slice.csv");

    expect(list.map((g) => g.id)).toEqual(["lastcombat"]);
    expect(own.status).toBe(200);
    expect(await own.text()).toBe("combat numbers");
    expect(own.headers.get("content-type")).toMatch(/text\/csv/);
    expect(own.headers.get("cache-control")).toBe("no-store");
    expect(other.status).toBe(404);
    expect(readFile).toHaveBeenCalledTimes(1);
  });

  test("a second viewer with the other game gets the mirror image", async () => {
    const { get } = setup(["slicemaster"]);

    expect((await get("slice.csv")).status).toBe(200);
    expect((await get("combat.csv")).status).toBe(404);
  });

  test("an account with no game sees an empty list and no file", async () => {
    const { get, readFile } = setup([]);

    expect(await (await get("games.json")).json()).toEqual([]);
    expect((await get("slice.csv")).status).toBe(404);
    expect(readFile).not.toHaveBeenCalled();
  });

  test("a viewer of every game reads every declared file", async () => {
    const { get } = setup(null);

    expect(((await (await get("games.json")).json()) as GameInfo[]).map((g) => g.id)).toEqual(["slicemaster", "lastcombat"]);
    expect(await (await get("slice.csv")).text()).toBe("slice numbers");
  });

  test.each([["../secrets.csv"], ["games.json.bak"], ["unknown.csv"], [".env.local"]])("a name games.json does not declare (%s) is never read", async (name) => {
    const { get, readFile } = setup(null);

    expect((await get(name)).status).toBe(404);
    expect(readFile).not.toHaveBeenCalled();
  });

  test("a declared file that has not been added yet is 404", async () => {
    const { get } = setup(null);

    expect((await get("combat_b.csv")).status).toBe(404);
  });
});
