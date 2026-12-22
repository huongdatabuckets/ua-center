import { describe, expect, test, vi } from "vitest";
import { createReportHandler, type ReportApiDeps } from "./report-api";
import { DataLoadError, type DataSource, type GameInfo, type LeafRow } from "./types";

const MCP_TOKEN = "test-key-not-real";
const GAME: GameInfo = {
  id: "slicemaster",
  name: "Slice Master",
  bundle: "com.sg.slice.master.drop.fest.jam",
  platform: "android",
  publisher: "Super Game",
  orgId: 10064,
  insightId: 81523,
  files: [],
};
const CONFIGURED = { mcpUrl: "https://databuckets.example.test/" };
const VIEWER = { games: null, limitKey: "tester", mcpToken: MCP_TOKEN };
const OK_QUERY = "game=slicemaster&from=20261129&to=20261217";

function deps(overrides: Partial<ReportApiDeps> = {}, load: DataSource["load"] = async () => [] as LeafRow[]) {
  const source: DataSource = { listGames: async () => [GAME], load: vi.fn(load) };
  const createSource = vi.fn(() => source);
  return {
    source,
    createSource,
    deps: {
      authorize: () => VIEWER,
      allow: () => true,
      readEnv: () => CONFIGURED,
      loadGames: async () => [GAME],
      createSource,
      log: vi.fn(),
      ...overrides,
    } satisfies ReportApiDeps,
  };
}

const call = async (d: ReportApiDeps, query: string) => {
  const response = await createReportHandler(d)(new Request(`http://localhost/api/report?${query}`));
  return { status: response.status, body: (await response.json()) as { success: boolean; data: unknown; error: string | null } };
};

describe("/api/report handler", () => {
  test.each([
    [{ mcpUrl: undefined }],
    [{ mcpUrl: "" }],
    [{ mcpUrl: "   " }],
  ])("returns 501 while Databuckets is not configured (%j)", async (env) => {
    const { deps: d, createSource } = deps({ readEnv: () => env });

    const { status, body } = await call(d, OK_QUERY);

    expect(status).toBe(501);
    expect(body).toEqual({ success: false, data: null, error: expect.stringMatching(/not configured/i) });
    expect(createSource).not.toHaveBeenCalled();
  });

  test("refuses a request another website started, before touching Databuckets", async () => {
    const { deps: d, createSource } = deps();
    const request = new Request(`http://localhost/api/report?${OK_QUERY}`, { headers: { "sec-fetch-site": "cross-site" } });

    const response = await createReportHandler(d)(request);

    expect(response.status).toBe(403);
    expect(createSource).not.toHaveBeenCalled();
  });

  test("answers 401 without a session and 429 past the request limit, before touching Databuckets", async () => {
    const signedOut = deps({ authorize: () => null });
    const limited = deps({ allow: () => false });

    expect((await call(signedOut.deps, OK_QUERY)).status).toBe(401);
    expect((await call(limited.deps, OK_QUERY)).status).toBe(429);
    expect(signedOut.createSource).not.toHaveBeenCalled();
    expect(limited.createSource).not.toHaveBeenCalled();
  });

  test("answers 428 until the viewer has entered their MCP token, and uses that token for the source", async () => {
    const without = deps({ authorize: () => ({ ...VIEWER, mcpToken: null }) });
    const withToken = deps();

    const { status, body } = await call(without.deps, OK_QUERY);
    await call(withToken.deps, OK_QUERY);

    expect(status).toBe(428);
    expect(body.error).toMatch(/MCP token/);
    expect(without.createSource).not.toHaveBeenCalled();
    expect(withToken.createSource).toHaveBeenCalledWith({ mcpUrl: CONFIGURED.mcpUrl, mcpToken: MCP_TOKEN }, [GAME]);
  });

  test("a game the viewer may not open is answered like an unknown game", async () => {
    const { deps: d, createSource } = deps({ authorize: () => ({ ...VIEWER, games: ["othergame"] }) });

    const { status, body } = await call(d, OK_QUERY);

    expect(status).toBe(404);
    expect(body.error).toMatch(/unknown game/);
    expect(createSource).not.toHaveBeenCalled();
  });

  test("returns the leaf rows in the success envelope", async () => {
    const { deps: d, source } = deps();

    const { status, body } = await call(d, `${OK_QUERY}&network=applovin&network=unity&country=US`);

    expect(status).toBe(200);
    expect(body).toEqual({ success: true, data: [], error: null });
    expect(source.load).toHaveBeenCalledWith("slicemaster", {
      from: 20261129,
      to: 20261217,
      network: ["applovin", "unity"],
      campaign: [],
      country: ["US"],
    });
  });

  test.each([
    ["game missing", "from=20261129&to=20261217"],
    ["bad game id", "game=../etc&from=20261129&to=20261217"],
    ["bad date", "game=slicemaster&from=2026-11-29&to=20261217"],
    ["from after to", "game=slicemaster&from=20261217&to=20261129"],
    ["range too long", "game=slicemaster&from=20250101&to=20261217"],
    ["too many filter values", `${OK_QUERY}&${Array.from({ length: 201 }, (_, i) => `network=n${i}`).join("&")}`],
    ["filter value too long", `${OK_QUERY}&campaign=${"x".repeat(257)}`],
  ])("returns 400 for %s", async (_label, query) => {
    const { deps: d } = deps();
    const { status, body } = await call(d, query);

    expect(status).toBe(400);
    expect(body.success).toBe(false);
  });

  test("returns 404 for an unknown game", async () => {
    const { deps: d } = deps();
    expect((await call(d, "game=unknown&from=20261129&to=20261217")).status).toBe(404);
  });

  test.each([
    ["UNSUPPORTED", 501],
    ["UPSTREAM", 502],
    ["RATE_LIMITED", 429],
    ["INVALID_VALUE", 502],
  ] as const)("maps %s from the source to HTTP %i", async (code, status) => {
    const { deps: d } = deps({}, async () => {
      throw new DataLoadError(code, `failure ${code}`);
    });
    expect((await call(d, OK_QUERY)).status).toBe(status);
  });

  test("unexpected errors give a generic 500, are logged, and never echo the MCP token", async () => {
    const { deps: d } = deps({}, async () => {
      throw new Error(`kaboom with ${MCP_TOKEN}`);
    });

    const { status, body } = await call(d, OK_QUERY);

    expect(status).toBe(500);
    expect(JSON.stringify(body)).not.toContain(MCP_TOKEN);
    expect(JSON.stringify(body)).not.toContain("kaboom");
    expect(d.log).toHaveBeenCalled();
    expect(JSON.stringify(vi.mocked(d.log).mock.calls)).not.toContain(MCP_TOKEN);
  });

  test("responses are not cached", async () => {
    const { deps: d } = deps();
    const response = await createReportHandler(d)(new Request(`http://localhost/api/report?${OK_QUERY}`));
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
