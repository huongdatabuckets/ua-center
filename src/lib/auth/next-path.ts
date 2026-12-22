/** The sign-in page. Shared by the server (proxy) and the client (sign-in form). */
export const LOGIN_PATH = "/login";
/** The page where a viewer enters their Databuckets MCP token. */
export const TOKEN_PATH = "/token";

const MAX_NEXT_LENGTH = 2048;

/**
 * Only an internal path is accepted as the place to go after signing in (no redirect to another site): it starts with
 * exactly one "/", not "//" or "/\\", has no control character, and is not the sign-in or token page itself.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || next.length > MAX_NEXT_LENGTH || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f\u007f]/.test(next)) return "/";
  if ([LOGIN_PATH, TOKEN_PATH].some((path) => next === path || next.startsWith(`${path}?`))) return "/";
  return next;
}

/** The token page, returning to `next` once the token is saved. */
export function tokenPath(next: string): string {
  const target = safeNext(next);
  return target === "/" ? TOKEN_PATH : `${TOKEN_PATH}?next=${encodeURIComponent(target)}`;
}

/** /api/report answers 428 when the viewer has no usable MCP token (none entered, broken cookie, another person's). */
export const TOKEN_REQUIRED_STATUS = 428;
