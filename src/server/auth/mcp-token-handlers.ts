import "server-only";

import { createMcpSession } from "@/lib/data/databuckets/mcp-session";
import { DataLoadError } from "@/lib/data/types";

import { fail, ok, readJson } from "../http/envelope";
import { clientKey, createRateLimiter, type RateLimiter } from "../http/rate-limit";
import { authConfig } from "./config";
import { readCookie, setCookieHeader } from "./cookies";
import type { Viewer } from "./guard";
import { sameOrigin } from "./handlers";
import { MCP_TOKEN_COOKIE, MCP_TOKEN_DEFAULTS, isMcpToken, mcpTokenSecret, openMcpToken, sealMcpToken } from "./mcp-token";

export const TOKEN_LIMITS = Object.freeze({
  bodyBytes: 4 * 1024,
  /** Saves per client in one window (each one calls Databuckets to check the token). */
  attempts: 10,
  windowMs: 15 * 60_000,
});

type Env = Readonly<Record<string, string | undefined>>;

const UNAUTHORIZED = "Sign in first.";
const CROSS_SITE = "The request is not valid.";
const TOO_MANY = "Too many attempts to save a token. Wait 15 minutes and try again.";
const BAD_FORMAT = "A Databuckets MCP token looks like dbmcp_… (from Databuckets, MCP section).";
const UNREACHABLE = "The token could not be checked with Databuckets. Try again in a few minutes.";
const NOT_CONFIGURED = "This server is not set up to read Databuckets through MCP.";
const NO_SECRET = "This server cannot store tokens yet (AUTH_SECRET is missing). Contact the administrator.";

export interface TokenHandlerDeps {
  /** The signed-in viewer of the request; null is answered 401. */
  readonly authorize: (request: Request) => Viewer | null;
  readonly env?: Env;
  /** Checks the token with Databuckets MCP (default: opens a session). A refused token throws DataLoadError. */
  readonly verify?: (token: string, url: string) => Promise<void>;
  readonly limiter?: RateLimiter;
  readonly logError?: (message: string, error: unknown) => void;
}

/** The token cookie is sent over HTTPS only, unless AUTH_COOKIE_SECURE=0 (like the session cookie). */
function secureCookie(env: Env): boolean {
  const config = authConfig();
  return config.mode === "enabled" ? config.secureCookie : env.AUTH_COOKIE_SECURE?.trim() !== "0";
}

const defaultVerify = async (token: string, url: string): Promise<void> => {
  await createMcpSession({ url, token });
};

/** The viewer's own token from the request cookie, or null (none, broken, another person's, or no AUTH_SECRET). */
export function viewerMcpToken(request: Request, viewer: Viewer, env: Env = process.env): string | null {
  return openMcpToken(readCookie(request, MCP_TOKEN_COOKIE), mcpTokenSecret(env), viewer.email);
}

/**
 * POST /api/mcp-token `{ token }`: checks the token with Databuckets MCP and, when it is accepted, stores it in the
 * encrypted HttpOnly cookie. DELETE /api/mcp-token: removes the cookie. Both only take requests from the app's own
 * pages (same-host Origin).
 */
export function createTokenHandlers(deps: TokenHandlerDeps) {
  const env = deps.env ?? process.env;
  const limiter = deps.limiter ?? createRateLimiter({ limit: TOKEN_LIMITS.attempts, windowMs: TOKEN_LIMITS.windowMs });
  const verify = deps.verify ?? defaultVerify;
  const logError = deps.logError ?? ((message: string, error: unknown) => console.error(`[mcp-token] ${message}`, error));

  async function POST(request: Request): Promise<Response> {
    const viewer = deps.authorize(request);
    if (!viewer) return fail(401, UNAUTHORIZED);
    if (!sameOrigin(request)) return fail(403, CROSS_SITE);
    const url = env.DATABUCKETS_MCP_URL?.trim();
    if (!url) return fail(501, NOT_CONFIGURED);
    const secret = mcpTokenSecret(env);
    if (!secret) return fail(503, NO_SECRET);
    if (!limiter.take(viewer.email ?? `ip:${clientKey(request.headers)}`)) return fail(429, TOO_MANY, { "Retry-After": "900" });
    const body = await readJson(request, TOKEN_LIMITS.bodyBytes);
    if (body instanceof Response) return body;
    const token = readToken(body.value);
    if (!token) return fail(400, BAD_FORMAT);
    try {
      await verify(token, url);
    } catch (error) {
      // Messages of DataLoadError are written for users and hold no token.
      if (error instanceof DataLoadError) return fail(400, `Databuckets did not accept this token: ${error.message}`);
      logError("checking the MCP token failed", error instanceof Error ? error.name : typeof error);
      return fail(502, UNREACHABLE);
    }
    const response = ok({ saved: true });
    const value = sealMcpToken(token, secret, viewer.email);
    response.headers.append("Set-Cookie", setCookieHeader(MCP_TOKEN_COOKIE, value, { maxAgeSeconds: MCP_TOKEN_DEFAULTS.maxAgeSeconds, secure: secureCookie(env) }));
    return response;
  }

  async function DELETE(request: Request): Promise<Response> {
    const viewer = deps.authorize(request);
    if (!viewer) return fail(401, UNAUTHORIZED);
    if (!sameOrigin(request)) return fail(403, CROSS_SITE);
    const response = ok({ cleared: true });
    response.headers.append("Set-Cookie", setCookieHeader(MCP_TOKEN_COOKIE, "", { maxAgeSeconds: 0, secure: secureCookie(env) }));
    return response;
  }

  return { POST, DELETE };
}

/** Exactly `{ token }` holding a well-formed MCP token (surrounding spaces from a paste are dropped). */
function readToken(value: unknown): string | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { token, ...rest } = value as Record<string, unknown>;
  if (Object.keys(rest).length > 0 || typeof token !== "string") return null;
  const trimmed = token.trim();
  return isMcpToken(trimmed) ? trimmed : null;
}
