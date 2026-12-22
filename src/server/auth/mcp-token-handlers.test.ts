import { describe, expect, test, vi } from "vitest";

import { DataLoadError } from "@/lib/data/types";

import { createRateLimiter } from "../http/rate-limit";
import type { Viewer } from "./guard";
import { MCP_TOKEN_COOKIE, openMcpToken, sealMcpToken } from "./mcp-token";
import { createTokenHandlers, viewerMcpToken, type TokenHandlerDeps } from "./mcp-token-handlers";

const SECRET = "k".repeat(40);
const TOKEN = `dbmcp_${"A1b2".repeat(8)}`;
const ORIGIN = "http://ua.test";
const MCP_URL = "https://databuckets.example.test/mcp";
const VIEWER: Viewer = { email: "an@studio.vn", games: null };
const ENV = { AUTH_SECRET: SECRET, AUTH_DISABLED: "1", DATABUCKETS_MCP_URL: MCP_URL };

function request(method: "POST" | "DELETE", body?: unknown, headers: Record<string, string> = {}) {
  return new Request(`${ORIGIN}/api/mcp-token`, {
    method,
    headers: { "content-type": "application/json", host: "ua.test", origin: ORIGIN, ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}

function handlers(overrides: Partial<TokenHandlerDeps> = {}) {
  const verify = vi.fn<NonNullable<TokenHandlerDeps["verify"]>>(async () => {});
  const logError = vi.fn();
  const deps: TokenHandlerDeps = { authorize: () => VIEWER, env: ENV, verify, logError, ...overrides };
  return { ...createTokenHandlers(deps), verify, logError };
}

const cookieOf = (response: Response) => response.headers.get("set-cookie") ?? "";
const cookieValue = (response: Response) => /^ua_mcp=([^;]*)/.exec(cookieOf(response))?.[1] ?? "";
const errorOf = async (response: Response) => ((await response.json()) as { error: string }).error;

describe("POST /api/mcp-token", () => {
  test("an accepted token is checked with Databuckets, then stored encrypted in an HttpOnly cookie only its owner can open", async () => {
    const { POST, verify } = handlers();

    const response = await POST(request("POST", { token: ` ${TOKEN} ` }));

    expect(response.status).toBe(200);
    expect(verify).toHaveBeenCalledWith(TOKEN, MCP_URL);
    expect(cookieOf(response)).toMatch(/HttpOnly/i);
    expect(cookieOf(response)).toMatch(/SameSite=Lax/i);
    expect(cookieOf(response)).toMatch(/Max-Age=15552000/);
    expect(cookieOf(response)).not.toContain(TOKEN);
    expect(await response.clone().text()).not.toContain(TOKEN);
    expect(openMcpToken(cookieValue(response), SECRET, "an@studio.vn")).toBe(TOKEN);
    expect(openMcpToken(cookieValue(response), SECRET, "binh@studio.vn")).toBeNull();
  });

  test("answers 401 when not signed in and 403 from another site, before checking anything", async () => {
    const signedOut = handlers({ authorize: () => null });
    const crossSite = handlers();

    expect((await signedOut.POST(request("POST", { token: TOKEN }))).status).toBe(401);
    expect((await crossSite.POST(request("POST", { token: TOKEN }, { origin: "http://evil.test" }))).status).toBe(403);
    expect(signedOut.verify).not.toHaveBeenCalled();
    expect(crossSite.verify).not.toHaveBeenCalled();
  });

  test("answers 501 without the MCP address and 503 without AUTH_SECRET", async () => {
    const noUrl = handlers({ env: { AUTH_SECRET: SECRET, AUTH_DISABLED: "1" } });
    const noSecret = handlers({ env: { AUTH_DISABLED: "1", DATABUCKETS_MCP_URL: MCP_URL } });

    expect((await noUrl.POST(request("POST", { token: TOKEN }))).status).toBe(501);
    expect((await noSecret.POST(request("POST", { token: TOKEN }))).status).toBe(503);
    expect(noSecret.verify).not.toHaveBeenCalled();
  });

  test.each([[{ token: "abc" }], [{ token: 12 }], [{ token: TOKEN, extra: 1 }], [{}], [[TOKEN]], ["not json"]])("refuses a malformed body %j without calling Databuckets", async (body) => {
    const { POST, verify } = handlers();

    const response = await POST(request("POST", body));

    expect(response.status).toBe(400);
    expect(cookieOf(response)).toBe("");
    expect(verify).not.toHaveBeenCalled();
  });

  test("a token Databuckets refuses is answered 400 with the reason and no cookie", async () => {
    const { POST } = handlers({
      verify: async () => {
        throw new DataLoadError("UPSTREAM", "Databuckets MCP refused the token (HTTP 401)");
      },
    });

    const response = await POST(request("POST", { token: TOKEN }));

    expect(response.status).toBe(400);
    expect(await errorOf(response)).toMatch(/did not accept this token.*HTTP 401/);
    expect(cookieOf(response)).toBe("");
  });

  test("an unexpected failure is answered 502 and logged without the token", async () => {
    const { POST, logError } = handlers({
      verify: async () => {
        throw new TypeError(`boom ${TOKEN}`);
      },
    });

    const response = await POST(request("POST", { token: TOKEN }));

    expect(response.status).toBe(502);
    expect(await errorOf(response)).not.toContain(TOKEN);
    expect(JSON.stringify(logError.mock.calls)).not.toContain(TOKEN);
  });

  test("stops after the allowed number of attempts per account", async () => {
    const { POST } = handlers({ limiter: createRateLimiter({ limit: 1, windowMs: 60_000 }) });

    expect((await POST(request("POST", { token: TOKEN }))).status).toBe(200);
    const second = await POST(request("POST", { token: TOKEN }));

    expect(second.status).toBe(429);
    expect(second.headers.get("retry-after")).toBe("900");
  });
});

describe("DELETE /api/mcp-token", () => {
  test("clears the cookie", async () => {
    const response = await handlers().DELETE(request("DELETE"));

    expect(response.status).toBe(200);
    expect(cookieOf(response)).toMatch(/^ua_mcp=;/);
    expect(cookieOf(response)).toMatch(/Max-Age=0/);
  });

  test("answers 401 when not signed in and 403 from another site", async () => {
    expect((await handlers({ authorize: () => null }).DELETE(request("DELETE"))).status).toBe(401);
    expect((await handlers().DELETE(request("DELETE", undefined, { origin: "http://evil.test" }))).status).toBe(403);
  });
});

describe("viewerMcpToken", () => {
  const withCookie = (value: string) => new Request(`${ORIGIN}/api/report`, { headers: { cookie: `${MCP_TOKEN_COOKIE}=${value}` } });

  test("reads the viewer's own token from the request cookie", () => {
    expect(viewerMcpToken(withCookie(sealMcpToken(TOKEN, SECRET, VIEWER.email)), VIEWER, ENV)).toBe(TOKEN);
  });

  test("gives null without a cookie, for another person's cookie, or without AUTH_SECRET", () => {
    const value = sealMcpToken(TOKEN, SECRET, "binh@studio.vn");

    expect(viewerMcpToken(new Request(`${ORIGIN}/api/report`), VIEWER, ENV)).toBeNull();
    expect(viewerMcpToken(withCookie(value), VIEWER, ENV)).toBeNull();
    expect(viewerMcpToken(withCookie(sealMcpToken(TOKEN, SECRET, VIEWER.email)), VIEWER, {})).toBeNull();
  });
});
