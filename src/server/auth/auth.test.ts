import { beforeAll, describe, expect, test } from "vitest";

import { safeNext, tokenPath } from "@/lib/auth/next-path";

import { readAuthConfig, type AuthConfig } from "./config";
import { decideAccess, isGameDenied, sessionFor, viewerFor } from "./guard";
import { hashPassword } from "./password";
import { createSessionToken, verifySessionToken } from "./session";

const SECRET = "s".repeat(40);
const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 18);
const PAGE = "/apps/slicemaster/campaign-center";
let HASH = "";

beforeAll(async () => {
  HASH = await hashPassword("a test password", { N: 1024, r: 8, p: 1 });
});

const env = (extra: Record<string, string> = {}) => ({ AUTH_SECRET: SECRET, AUTH_USERS: `An@Studio.vn=${HASH}`, ...extra });
const enabled = (): AuthConfig => readAuthConfig(env());
const token = (sub = "an@studio.vn") => createSessionToken(sub, SECRET, NOW, HOUR);

describe("session token", () => {
  test("verifies after it is made; expired or signed with another secret gives null", () => {
    expect(verifySessionToken(token(), SECRET, NOW + 1)).toEqual({ sub: "an@studio.vn", iat: NOW, exp: NOW + HOUR });
    expect(verifySessionToken(token(), SECRET, NOW + HOUR)).toBeNull();
    expect(verifySessionToken(token(), "k".repeat(40), NOW)).toBeNull();
    expect(verifySessionToken(token(), SECRET, NOW - 1)).toBeNull();
  });

  test("a changed payload, an empty, broken or oversized token gives null", () => {
    const [, signature] = token().split(".");
    const forged = `${Buffer.from(JSON.stringify({ v: 1, sub: "admin@studio.vn", iat: NOW, exp: NOW + HOUR })).toString("base64url")}.${signature}`;

    for (const bad of [forged, undefined, "", "abc", "a.b.c", ".x", "x".repeat(2000)]) expect(verifySessionToken(bad, SECRET, NOW)).toBeNull();
  });
});

describe("readAuthConfig", () => {
  test("reads accounts (lower-case emails), session length and the Secure cookie flag", () => {
    const config = readAuthConfig(env({ AUTH_SESSION_HOURS: "8", AUTH_COOKIE_SECURE: "0" }));

    expect(config).toMatchObject({ mode: "enabled", sessionMs: 8 * HOUR, secureCookie: false });
    expect(config.mode === "enabled" && [...config.users.keys()]).toEqual(["an@studio.vn"]);
    expect(enabled()).toMatchObject({ sessionMs: 12 * HOUR, secureCookie: true });
  });

  test("AUTH_DISABLED=1 turns sign-in off", () => {
    expect(readAuthConfig({ AUTH_DISABLED: "1" })).toEqual({ mode: "disabled" });
  });

  test("a missing or wrong setting is misconfigured (everything blocked), never open", () => {
    const cases: Record<string, string>[] = [
      {},
      { AUTH_SECRET: "short", AUTH_USERS: `a@b.vn=${HASH}` },
      { AUTH_SECRET: SECRET },
      { AUTH_SECRET: SECRET, AUTH_USERS: "a@b.vn=password" },
      { AUTH_SECRET: SECRET, AUTH_USERS: `not-an-email=${HASH}` },
      { AUTH_SECRET: SECRET, AUTH_USERS: `a@b.vn=${HASH},A@b.vn=${HASH}` },
      { ...env(), AUTH_SESSION_HOURS: "0" },
      { ...env(), AUTH_SESSION_HOURS: "abc" },
      { AUTH_DISABLED: "true", ...env({ AUTH_SECRET: "" }) },
      env({ AUTH_GAMES: "an@studio.vn=slice master" }),
      env({ AUTH_GAMES: "an@studio.vn=" }),
      env({ AUTH_GAMES: "binh@studio.vn=slicemaster" }),
      env({ AUTH_GAMES: "an@studio.vn=slicemaster,AN@studio.vn=lastcombat" }),
      env({ AUTH_GAMES: "slicemaster" }),
      env({ AUTH_USERS: "an@studio.vn=google" }),
    ];
    for (const c of cases) expect(readAuthConfig(c).mode).toBe("misconfigured");
  });
});

describe("games per account (AUTH_GAMES)", () => {
  const users = () => `An@Studio.vn=${HASH},binh@studio.vn=${HASH},chi@studio.vn=${HASH}`;
  const scoped = () => readAuthConfig(env({ AUTH_USERS: users(), AUTH_GAMES: " AN@studio.vn = lastcombat | slicemaster , binh@studio.vn=*" }));

  test("reads the game list of each email; * is every game", () => {
    expect(viewerFor(scoped(), token(), NOW)).toEqual({ email: "an@studio.vn", games: ["lastcombat", "slicemaster"] });
    expect(viewerFor(scoped(), token("binh@studio.vn"), NOW)).toEqual({ email: "binh@studio.vn", games: null });
  });

  test("once AUTH_GAMES is set, an account left out of it opens no game", () => {
    expect(viewerFor(scoped(), token("chi@studio.vn"), NOW)).toEqual({ email: "chi@studio.vn", games: [] });
  });

  test("without AUTH_GAMES every account opens every game; so does everyone when sign-in is off", () => {
    expect(viewerFor(enabled(), token(), NOW)).toEqual({ email: "an@studio.vn", games: null });
    expect(viewerFor({ mode: "disabled" }, undefined, NOW)).toEqual({ email: null, games: null });
  });

  test("not signed in, or set up wrong, there is no viewer", () => {
    expect(viewerFor(scoped(), "junk", NOW)).toBeNull();
    expect(viewerFor({ mode: "misconfigured", reason: "x" }, token(), NOW)).toBeNull();
  });

  test("a page of a game the account may not open goes home; other pages and allowed games pass", () => {
    const config = readAuthConfig(env({ AUTH_GAMES: "an@studio.vn=slicemaster" }));

    expect(decideAccess(config, "/apps/lastcombat/campaign-center", "", token(), NOW)).toEqual({ kind: "forbidden", to: "/" });
    expect(decideAccess(config, "/apps/lastcombat", "", token(), NOW)).toEqual({ kind: "forbidden", to: "/" });
    expect(decideAccess(config, PAGE, "", token(), NOW).kind).toBe("allow");
    expect(decideAccess(config, "/", "", token(), NOW).kind).toBe("allow");
    expect(decideAccess(config, "/api/report", "", token(), NOW).kind).toBe("allow");
    // Not signed in: the sign-in page comes first, so no game name leaks.
    expect(decideAccess(config, "/apps/lastcombat", "", undefined, NOW).kind).toBe("login");
  });

  test("isGameDenied refuses only games outside the viewer's list", () => {
    const viewer = { email: "an@studio.vn", games: ["slicemaster"] };

    expect(isGameDenied(viewer, "lastcombat")).toBe(true);
    expect(isGameDenied(viewer, "slicemaster")).toBe(false);
    expect(isGameDenied({ email: null, games: null }, "lastcombat")).toBe(false);
    for (const other of [undefined, null, 1, ""]) expect(isGameDenied(viewer, other)).toBe(false);
  });
});

describe("decideAccess", () => {
  test("a session passes; without one a page goes to sign-in and an API answers 401", () => {
    const config = enabled();

    expect(decideAccess(config, PAGE, "?view=country", token(), NOW)).toMatchObject({ kind: "allow", session: { sub: "an@studio.vn" } });
    expect(decideAccess(config, PAGE, "?view=country", undefined, NOW)).toEqual({ kind: "login", next: `${PAGE}?view=country` });
    expect(decideAccess(config, "/api/report", "", undefined, NOW)).toEqual({ kind: "unauthorized" });
    expect(decideAccess(config, "/api/auth/me", "", "junk", NOW)).toEqual({ kind: "unauthorized" });
    expect(decideAccess(config, "/data/slicemaster_20261129_20261217.csv", "", undefined, NOW).kind).toBe("login");
  });

  test("the sign-in page and the sign-in / sign-out API are open to everyone", () => {
    for (const path of ["/login", "/api/auth/login", "/api/auth/logout"]) expect(decideAccess(enabled(), path, "", undefined, NOW).kind).toBe("allow");
  });

  test("an account removed from AUTH_USERS loses its old session", () => {
    const other = readAuthConfig({ AUTH_SECRET: SECRET, AUTH_USERS: `binh@studio.vn=${HASH}` });

    expect(sessionFor(other, token(), NOW)).toBeNull();
    expect(decideAccess(other, "/", "", token(), NOW).kind).toBe("login");
  });

  test("sign-in off lets everything through; set up wrong blocks every path", () => {
    expect(decideAccess({ mode: "disabled" }, "/api/report", "", undefined, NOW)).toEqual({ kind: "allow", session: null });
    expect(decideAccess({ mode: "misconfigured", reason: "x" }, "/login", "", token(), NOW)).toEqual({ kind: "unavailable", reason: "x" });
  });
});

describe("safeNext", () => {
  test("accepts internal paths only", () => {
    expect(safeNext(`${PAGE}?view=country`)).toBe(`${PAGE}?view=country`);
    for (const bad of [null, "", "https://evil.example", "//evil.example", "/\\evil.example", "apps", "/a\nb", "/login", "/login?next=/x", "/token", "/token?next=/x", `/${"a".repeat(3000)}`]) {
      expect(safeNext(bad)).toBe("/");
    }
  });
});

describe("tokenPath", () => {
  test("carries an internal page to come back to, and nothing else", () => {
    expect(tokenPath(`${PAGE}?view=country`)).toBe(`/token?next=${encodeURIComponent(`${PAGE}?view=country`)}`);
    expect(tokenPath("/")).toBe("/token");
    expect(tokenPath("https://evil.example")).toBe("/token");
  });
});
