/** The sign-in page. Shared by the server (proxy) and the client (sign-in form). */
export const LOGIN_PATH = "/login";

const MAX_NEXT_LENGTH = 2048;

/**
 * Only an internal path is accepted as the place to go after signing in (no redirect to another site): it starts with
 * exactly one "/", not "//" or "/\\", has no control character, and is not the sign-in page itself.
 */
export function safeNext(next: string | null | undefined): string {
  if (!next || next.length > MAX_NEXT_LENGTH || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f\u007f]/.test(next)) return "/";
  if (next === LOGIN_PATH || next.startsWith(`${LOGIN_PATH}?`)) return "/";
  return next;
}
