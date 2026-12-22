import { LOGIN_PATH } from "@/lib/auth/next-path";
import { canOpenGame, type Viewer } from "@/lib/auth/viewer";

import { GOOGLE_CALLBACK_PATH, type AuthConfig, type EnabledAuthConfig } from "./config";
import { verifySessionToken, type Session } from "./session";

/** Open to people who are not signed in: the sign-in page, the sign-in / sign-out API, the Google flow. */
const PUBLIC_PATHS = new Set([LOGIN_PATH, "/api/auth/login", "/api/auth/logout", "/api/auth/google/start", GOOGLE_CALLBACK_PATH]);
/** Pages of one game live under /apps/<game>. */
const GAME_PAGE = /^\/apps\/([^/]+)/;

export type AccessDecision =
  | { readonly kind: "allow"; readonly session: Session | null }
  /** A page: go to the sign-in page, come back to `next` afterwards. */
  | { readonly kind: "login"; readonly next: string }
  /** A page of a game the account may not open: go to `to`. */
  | { readonly kind: "forbidden"; readonly to: string }
  /** An API: answer 401. */
  | { readonly kind: "unauthorized" }
  /** Sign-in is set up wrong: block everything (503). */
  | { readonly kind: "unavailable"; readonly reason: string };

/** The valid session of a token (signature, expiry, account still in AUTH_USERS), or null. */
export function sessionFor(config: AuthConfig, token: string | undefined, now: number): Session | null {
  if (config.mode !== "enabled") return null;
  const session = verifySessionToken(token, config.secret, now);
  return session && config.users.has(session.sub) ? session : null;
}

export type { Viewer };

const EVERYONE: Viewer = Object.freeze({ email: null, games: null });

/** The viewer of a token: with sign-in off, everyone opens every game; set up wrong or not signed in, null. */
export function viewerFor(config: AuthConfig, token: string | undefined, now: number): Viewer | null {
  if (config.mode === "disabled") return EVERYONE;
  if (config.mode !== "enabled") return null;
  const session = sessionFor(config, token, now);
  return session && viewerOf(config, session);
}

function viewerOf(config: EnabledAuthConfig, session: Session): Viewer {
  // A null value in the map means "every game" (`*`), so an absent email is told apart with has(), not ??.
  const games = !config.games ? null : config.games.has(session.sub) ? config.games.get(session.sub)! : [];
  return { email: session.sub, games };
}

/** A `game` value the viewer may not open. Anything that is not a string is left to the parameter checks. */
export function isGameDenied(viewer: Viewer, game: unknown): boolean {
  return typeof game === "string" && game !== "" && !canOpenGame(viewer, game);
}

/** The decision for one request: let through, sign-in page, away from a game, 401 or 503. Pure, so it can be tested. */
export function decideAccess(config: AuthConfig, pathname: string, search: string, token: string | undefined, now: number): AccessDecision {
  if (config.mode === "disabled") return { kind: "allow", session: null };
  if (config.mode === "misconfigured") return { kind: "unavailable", reason: config.reason };
  if (PUBLIC_PATHS.has(pathname)) return { kind: "allow", session: sessionFor(config, token, now) };
  const session = sessionFor(config, token, now);
  if (!session) return pathname.startsWith("/api/") ? { kind: "unauthorized" } : { kind: "login", next: `${pathname}${search}` };
  const game = GAME_PAGE.exec(pathname)?.[1];
  if (game && isGameDenied(viewerOf(config, session), decodeURIComponentSafe(game))) return { kind: "forbidden", to: "/" };
  return { kind: "allow", session };
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
